
import os
from pathlib import Path
import shutil
import tempfile
from uuid import uuid4

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    UploadFile,
    File,
    status,
)
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.auth import get_current_user
from backend.database import get_db
from backend.models import User, Business, BusinessMember, Dataset, DatasetProcessing
from backend.business_schemas import (
    BusinessCreateRequest,
    BusinessJoinRequest,
    BusinessDeleteResponse,
    BusinessMembershipResponse,
    BusinessDetailResponse,
    BusinessUpdateRequest,
    BusinessMemberAddRequest,
    BusinessMemberDetailResponse,
    BusinessMemberRemoveResponse,
    DatasetUploadResponse,
    DatasetPreviewResponse,
    DatasetMappingRequest,
    DatasetMappingResponse,
    DatasetProcessingResponse,
    DatasetListItemResponse,
    DatasetDeleteResponse,
)

from backend.dataset_validation import ( DatasetValidationError, inspect_dataset,)
from backend.dataset_processing import ( DatasetProcessingError, process_uploaded_dataset,  validate_dataset_mapping,)
from backend.storage import (
    StorageAuthError,
    StorageConfigurationError,
    StorageError,
    StorageNetworkError,
    StorageNotFoundError,
    delete_object as delete_storage_object,
    open_local_copy as open_storage_local_copy,
    save_processed_file as save_storage_processed_file,
    save_upload_fileobj as save_storage_upload_fileobj,
)


def _raise_storage_http_error(
    exc: StorageError,
    *,
    missing_detail: str = "Dataset file not found.",
) -> None:
    if isinstance(exc, StorageNotFoundError):
        raise HTTPException(status_code=404, detail=missing_detail) from exc
    if isinstance(exc, (StorageAuthError, StorageConfigurationError, StorageNetworkError)):
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    raise HTTPException(status_code=500, detail=str(exc)) from exc


router = APIRouter(prefix="/businesses", tags=["Businesses"])

PROJECT_ROOT = Path(__file__).resolve().parents[1]


def resolve_upload_dir() -> Path:
    """Resolve the dataset upload directory from UPLOAD_DIR or default project path."""
    return Path(
        os.getenv("UPLOAD_DIR", str(PROJECT_ROOT / "data" / "uploads"))
    ).resolve()


UPLOAD_DIR = resolve_upload_dir()
MAX_FILE_SIZE = 50 * 1024 * 1024  # 50 MB

ALLOWED_EXTENSIONS = {".csv", ".xlsx"}


def get_current_business(
    business_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Business:

    membership = (
        db.query(BusinessMember)
        .filter(
            BusinessMember.business_id == business_id,
            BusinessMember.user_id == current_user.id,
            BusinessMember.status == "APPROVED",
        )
        .first()
    )

    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Business not found.",
        )

    return membership.business


def require_business_owner(
    business_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Business:
    membership = (
        db.query(BusinessMember)
        .filter(
            BusinessMember.business_id == business_id,
            BusinessMember.user_id == current_user.id,
            BusinessMember.status == "APPROVED",
        )
        .first()
    )

    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Business not found.",
        )

    if membership.role != "owner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only business owners can perform this action.",
        )

    return membership.business



@router.get(
    "",
    response_model=list[BusinessMembershipResponse],
)
def get_my_businesses(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    memberships = (
        db.query(BusinessMember)
        .filter(BusinessMember.user_id == current_user.id)
        .all()
    )

    return [
        BusinessMembershipResponse(
            business_id=membership.business.id,
            business_name=membership.business.business_name,
            role=membership.role,
            status=membership.status,
        )
        for membership in memberships
    ]



@router.post(
    "",
    response_model=BusinessMembershipResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_business_workspace(
    data: BusinessCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    existing_memberships = (
        db.query(BusinessMember)
        .filter(BusinessMember.user_id == current_user.id)
        .all()
    )
    if any(
        m.business.business_name.casefold() == data.business_name.casefold()
        for m in existing_memberships
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have a workspace with this name.",
        )

    business = Business(business_name=data.business_name)
    try:
        db.add(business)
        db.flush()
        membership = BusinessMember(
            user_id=current_user.id,
            business_id=business.id,
            role="owner",
        )
        db.add(membership)
        db.commit()
        db.refresh(business)
    except Exception:
        db.rollback()
        raise

    return BusinessMembershipResponse(
        business_id=business.id,
        business_name=business.business_name,
        role="owner",
    )


@router.post(
    "/join-request",
    response_model=BusinessMembershipResponse,
    status_code=status.HTTP_201_CREATED,
)
def request_to_join_business(
    data: BusinessJoinRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    business = (
        db.query(Business)
        .filter(func.lower(Business.business_name) == data.business_name.lower())
        .first()
    )
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No workspace found with that business name.",
        )

    existing = (
        db.query(BusinessMember)
        .filter(
            BusinessMember.business_id == business.id,
            BusinessMember.user_id == current_user.id,
        )
        .first()
    )
    if existing is not None:
        detail = (
            "You already have a pending request for this workspace."
            if existing.status == "PENDING"
            else "You are already a member of this workspace."
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=detail,
        )

    membership = BusinessMember(
        user_id=current_user.id,
        business_id=business.id,
        role="member",
        status="PENDING",
    )
    try:
        db.add(membership)
        db.commit()
        db.refresh(membership)
    except Exception:
        db.rollback()
        raise

    return BusinessMembershipResponse(
        business_id=business.id,
        business_name=business.business_name,
        role=membership.role,
        status=membership.status,
    )


@router.get(
    "/{business_id}",
    response_model=BusinessDetailResponse,
)
def get_business_details(
    business: Business = Depends(get_current_business),
    db: Session = Depends(get_db),
):
    member_count = (
        db.query(BusinessMember)
        .filter(
            BusinessMember.business_id == business.id,
            BusinessMember.status == "APPROVED",
        )
        .count()
    )
    dataset_count = (
        db.query(Dataset)
        .filter(Dataset.business_id == business.id)
        .count()
    )
    return BusinessDetailResponse(
        business_id=business.id,
        business_name=business.business_name,
        created_at=business.created_at,
        member_count=member_count,
        dataset_count=dataset_count,
        max_upload_size_bytes=MAX_FILE_SIZE,
        allowed_extensions=sorted(ALLOWED_EXTENSIONS),
    )


@router.patch(
    "/{business_id}",
    response_model=BusinessMembershipResponse,
)
def rename_business_workspace(
    data: BusinessUpdateRequest,
    business: Business = Depends(require_business_owner),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    existing_memberships = (
        db.query(BusinessMember)
        .filter(BusinessMember.user_id == current_user.id)
        .all()
    )
    if any(
        m.business_id != business.id
        and m.business.business_name.casefold() == data.business_name.casefold()
        for m in existing_memberships
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have a workspace with this name.",
        )

    business.business_name = data.business_name
    db.commit()
    db.refresh(business)

    return BusinessMembershipResponse(
        business_id=business.id,
        business_name=business.business_name,
        role="owner",
    )


@router.post(
    "/join-request",
    response_model=BusinessMembershipResponse,
    status_code=status.HTTP_201_CREATED,
)
def request_to_join_business(
    data: BusinessJoinRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    business = (
        db.query(Business)
        .filter(func.lower(Business.business_name) == data.business_name.lower())
        .first()
    )
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No workspace found with that business name.",
        )

    existing = (
        db.query(BusinessMember)
        .filter(
            BusinessMember.business_id == business.id,
            BusinessMember.user_id == current_user.id,
        )
        .first()
    )
    if existing is not None:
        detail = (
            "You already have a pending request for this workspace."
            if existing.status == "PENDING"
            else "You are already a member of this workspace."
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=detail,
        )

    membership = BusinessMember(
        user_id=current_user.id,
        business_id=business.id,
        role="member",
        status="PENDING",
    )
    try:
        db.add(membership)
        db.commit()
        db.refresh(membership)
    except Exception:
        db.rollback()
        raise

    return BusinessMembershipResponse(
        business_id=business.id,
        business_name=business.business_name,
        role=membership.role,
        status=membership.status,
    )


@router.delete(
    "/{business_id}",
    response_model=BusinessDeleteResponse,
)
def delete_business_workspace(
    business_id: int,
    business: Business = Depends(require_business_owner),
    db: Session = Depends(get_db),
):
    datasets = (
        db.query(Dataset)
        .filter(Dataset.business_id == business.id)
        .all()
    )
    processing_records = (
        db.query(DatasetProcessing)
        .filter(DatasetProcessing.business_id == business.id)
        .all()
    )
    memberships = (
        db.query(BusinessMember)
        .filter(BusinessMember.business_id == business.id)
        .all()
    )

    file_refs_to_remove: list[str] = []
    for ds in datasets:
        if ds.file_path:
            file_refs_to_remove.append(ds.file_path)
    for rec in processing_records:
        if rec.processed_file_path:
            file_refs_to_remove.append(rec.processed_file_path)

    upload_dir = UPLOAD_DIR / f"business_{business.id}"
    processed_dir = PROJECT_ROOT / "data" / "processed" / f"business_{business.id}"

    try:
        for rec in processing_records:
            db.delete(rec)
        for ds in datasets:
            db.delete(ds)
        for mem in memberships:
            db.delete(mem)
        db.delete(business)
        db.commit()
    except Exception:
        db.rollback()
        raise

    for file_ref in file_refs_to_remove:
        try:
            delete_storage_object(file_ref)
        except (OSError, StorageError):
            pass

    for dir_path in (upload_dir, processed_dir):
        try:
            if dir_path.is_dir():
                shutil.rmtree(dir_path, ignore_errors=True)
        except OSError:
            pass

    return BusinessDeleteResponse(
        business_id=business_id,
        deleted=True,
    )


@router.get(
    "/{business_id}/members",
    response_model=list[BusinessMemberDetailResponse],
)
def list_business_members(
    business: Business = Depends(require_business_owner),
    db: Session = Depends(get_db),
):
    memberships = (
        db.query(BusinessMember)
        .filter(BusinessMember.business_id == business.id)
        .all()
    )
    return [
        BusinessMemberDetailResponse(
            user_id=m.user.id,
            email=m.user.email,
            role=m.role,
            status=m.status,
            created_at=m.created_at,
        )
        for m in memberships
    ]


@router.post(
    "/{business_id}/members/{member_id}/approve",
    response_model=BusinessMemberDetailResponse,
)
def approve_business_member(
    member_id: int,
    business: Business = Depends(require_business_owner),
    db: Session = Depends(get_db),
):
    membership = (
        db.query(BusinessMember)
        .filter(
            BusinessMember.business_id == business.id,
            BusinessMember.user_id == member_id,
        )
        .first()
    )
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Member request not found.",
        )

    membership.status = "APPROVED"
    db.commit()
    db.refresh(membership)

    return BusinessMemberDetailResponse(
        user_id=membership.user.id,
        email=membership.user.email,
        role=membership.role,
        status=membership.status,
        created_at=membership.created_at,
    )


@router.post(
    "/{business_id}/members/{member_id}/reject",
    response_model=BusinessMemberRemoveResponse,
)
def reject_business_member(
    member_id: int,
    business: Business = Depends(require_business_owner),
    db: Session = Depends(get_db),
):
    membership = (
        db.query(BusinessMember)
        .filter(
            BusinessMember.business_id == business.id,
            BusinessMember.user_id == member_id,
        )
        .first()
    )
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Member request not found.",
        )
    if membership.role == "owner" or membership.status != "PENDING":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only pending member requests can be rejected.",
        )

    db.delete(membership)
    db.commit()
    return BusinessMemberRemoveResponse(
        business_id=business.id,
        user_id=member_id,
        removed=True,
    )


@router.post(
    "/{business_id}/members",
    response_model=BusinessMemberDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_business_member(
    data: BusinessMemberAddRequest,
    business: Business = Depends(require_business_owner),
    db: Session = Depends(get_db),
):
    target_user = db.query(User).filter(User.email == data.email).first()
    if target_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No registered user found with that email.",
        )

    existing = (
        db.query(BusinessMember)
        .filter(
            BusinessMember.business_id == business.id,
            BusinessMember.user_id == target_user.id,
        )
        .first()
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User is already a member of this business.",
        )

    membership = BusinessMember(
        business_id=business.id,
        user_id=target_user.id,
        role=data.role,
    )
    db.add(membership)
    db.commit()
    return BusinessMemberDetailResponse(
        user_id=target_user.id,
        email=target_user.email,
        role=membership.role,
    )


@router.delete(
    "/{business_id}/members/{user_id}",
    response_model=BusinessMemberRemoveResponse,
)
def remove_business_member(
    user_id: int,
    business: Business = Depends(require_business_owner),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Business owners cannot remove themselves.",
        )

    membership = (
        db.query(BusinessMember)
        .filter(
            BusinessMember.business_id == business.id,
            BusinessMember.user_id == user_id,
        )
        .first()
    )
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Business member not found.",
        )

    if membership.role == "owner":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot remove a business owner.",
        )

    db.delete(membership)
    db.commit()
    return BusinessMemberRemoveResponse(
        business_id=business.id,
        user_id=user_id,
        removed=True,
    )



@router.post(
    "/{business_id}/datasets/upload",
    response_model=DatasetUploadResponse,
    status_code=status.HTTP_201_CREATED,
)
def upload_dataset(
    business_id: int,
    file: UploadFile = File(...),
    current_business: Business = Depends(get_current_business),
    db: Session = Depends(get_db),
):
    original_filename = Path(file.filename or "").name

    if not original_filename:
        raise HTTPException(
            status_code=400,
            detail="Filename is required.",
        )

    file_extension = Path(original_filename).suffix.lower()

    if file_extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Only CSV and XLSX files are supported.",
        )

    total_size = 0
    stored_ref: str | None = None

    with tempfile.SpooledTemporaryFile(max_size=2 * 1024 * 1024, mode="w+b") as spooled:
        try:
            while chunk := file.file.read(1024 * 1024):
                total_size += len(chunk)

                if total_size > MAX_FILE_SIZE:
                    raise HTTPException(
                        status_code=413,
                        detail="File exceeds the 50 MB limit.",
                    )

                spooled.write(chunk)

            if total_size == 0:
                raise HTTPException(
                    status_code=400,
                    detail="Uploaded file is empty.",
                )

            try:
                stored_ref = save_storage_upload_fileobj(
                    business_id=current_business.id,
                    extension=file_extension,
                    fileobj=spooled,
                    local_upload_dir=UPLOAD_DIR,
                    content_type=file.content_type,
                )
            except StorageError as exc:
                _raise_storage_http_error(exc)

            dataset = Dataset(
                business_id=current_business.id,
                original_filename=original_filename,
                file_path=stored_ref,
                status="uploaded",
            )

            db.add(dataset)
            db.commit()
            db.refresh(dataset)

            return DatasetUploadResponse(
                dataset_id=dataset.id,
                business_id=dataset.business_id,
                original_filename=dataset.original_filename,
                status=dataset.status,
                uploaded_at=dataset.uploaded_at,
            )

        except Exception:
            db.rollback()

            if stored_ref is not None:
                try:
                    delete_storage_object(stored_ref)
                except (OSError, StorageError):
                    pass

            raise


@router.get(
    "/{business_id}/datasets/{dataset_id}/preview",
    response_model=DatasetPreviewResponse,
)
def preview_dataset(
    business_id: int,
    dataset_id: int,
    current_business: Business = Depends(get_current_business),
    db: Session = Depends(get_db),
):
    dataset = (
        db.query(Dataset)
        .filter(
            Dataset.id == dataset_id,
            Dataset.business_id == current_business.id,
        )
        .first()
    )

    if dataset is None:
        raise HTTPException(
            status_code=404,
            detail="Dataset not found.",
        )

    try:
        with open_storage_local_copy(dataset.file_path) as local_path:
            inspection = inspect_dataset(str(local_path))
    except StorageError as exc:
        _raise_storage_http_error(exc)
    except DatasetValidationError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    return DatasetPreviewResponse(
        dataset_id=dataset.id,
        business_id=current_business.id,
        original_filename=dataset.original_filename,
        columns=inspection["columns"],
        preview=inspection["preview"],
        sample_row_count=inspection["sample_row_count"],
    )


@router.put(
    "/{business_id}/datasets/{dataset_id}/mapping",
    response_model=DatasetMappingResponse,
)
def map_dataset_columns(
    business_id: int,
    dataset_id: int,
    mapping: DatasetMappingRequest,
    current_business: Business = Depends(get_current_business),
    db: Session = Depends(get_db),
):
    dataset = (
        db.query(Dataset)
        .filter(
            Dataset.id == dataset_id,
            Dataset.business_id == current_business.id,
        )
        .first()
    )

    if dataset is None:
        raise HTTPException(
            status_code=404,
            detail="Dataset not found.",
        )

    try:
        with open_storage_local_copy(dataset.file_path) as local_path:
            inspection = inspect_dataset(str(local_path))
            available_columns = inspection["columns"]

            selected_columns = [
                mapping.date_column,
                mapping.product_column,
                mapping.quantity_column,
            ]

            missing_columns = [
                column
                for column in selected_columns
                if column not in available_columns
            ]

            if missing_columns:
                raise HTTPException(
                    status_code=400,
                    detail=f"Columns not found in dataset: {missing_columns}",
                )

            # Validate the actual contents of the selected columns.
            validate_dataset_mapping(
                file_path=local_path,
                date_column=mapping.date_column,
                product_column=mapping.product_column,
                quantity_column=mapping.quantity_column,
            )
    except StorageError as exc:
        _raise_storage_http_error(exc)
    except DatasetValidationError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc
    except DatasetProcessingError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    dataset.date_column = mapping.date_column
    dataset.product_column = mapping.product_column
    dataset.quantity_column = mapping.quantity_column

    db.commit()
    db.refresh(dataset)

    return DatasetMappingResponse(
        dataset_id=dataset.id,
        business_id=dataset.business_id,
        date_column=dataset.date_column,
        product_column=dataset.product_column,
        quantity_column=dataset.quantity_column,
        status=dataset.status,
    )



@router.post(
    "/{business_id}/datasets/{dataset_id}/process",
    response_model=DatasetProcessingResponse,
)
def process_business_dataset(
    business_id: int,
    dataset_id: int,
    current_business: Business = Depends(get_current_business),
    db: Session = Depends(get_db),
):
    # Find a dataset belonging to the authenticated user's business.
    dataset = (
        db.query(Dataset)
        .filter(
            Dataset.id == dataset_id,
            Dataset.business_id == current_business.id,
        )
        .first()
    )

    if dataset is None:
        raise HTTPException(
            status_code=404,
            detail="Dataset not found.",
        )

    # Require all three column mappings before processing.
    if not all([
        dataset.date_column,
        dataset.product_column,
        dataset.quantity_column,
    ]):
        raise HTTPException(
            status_code=400,
            detail="Map the date, product, and quantity columns first.",
        )

    try:
        with open_storage_local_copy(dataset.file_path) as local_path:
            result = process_uploaded_dataset(
                file_path=local_path,
                date_column=dataset.date_column,
                product_column=dataset.product_column,
                quantity_column=dataset.quantity_column,
            )
    except StorageError as exc:
        _raise_storage_http_error(exc)
    except DatasetProcessingError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    local_processed_dir = PROJECT_ROOT / "data" / "processed"

    previous_processing = (
        db.query(DatasetProcessing)
        .filter(DatasetProcessing.dataset_id == dataset.id)
        .first()
    )

    old_output_ref = (
        previous_processing.processed_file_path
        if previous_processing is not None
        else None
    )

    report = result["cleaning_report"]
    weekly_sales = result["weekly_sales"]

    tmp_csv = tempfile.NamedTemporaryFile(suffix=".csv", delete=False)
    tmp_csv_path = Path(tmp_csv.name)
    tmp_csv.close()
    new_output_ref: str | None = None

    try:
        weekly_sales.to_csv(tmp_csv_path, index=False)
        try:
            new_output_ref = save_storage_processed_file(
                business_id=current_business.id,
                dataset_id=dataset.id,
                local_source_path=tmp_csv_path,
                local_processed_dir=local_processed_dir,
            )
        except StorageError as exc:
            _raise_storage_http_error(exc)

        if previous_processing is None:
            processing_record = DatasetProcessing(
                dataset_id=dataset.id,
                business_id=current_business.id,
                processed_file_path=new_output_ref,
                cleaning_report=report,
                retained_rows=report["retained_rows"],
            )
            db.add(processing_record)
        else:
            previous_processing.processed_file_path = new_output_ref
            previous_processing.cleaning_report = report
            previous_processing.retained_rows = report["retained_rows"]

        dataset.status = "processed"

        db.commit()

    except Exception:
        db.rollback()

        if new_output_ref is not None:
            try:
                delete_storage_object(new_output_ref)
            except (OSError, StorageError):
                pass

        raise
    finally:
        tmp_csv_path.unlink(missing_ok=True)

    # Remove the previous output only after the new result is committed.
    if old_output_ref is not None and old_output_ref != new_output_ref:
        try:
            delete_storage_object(old_output_ref)
        except (OSError, StorageError):
            pass

    return DatasetProcessingResponse(
        dataset_id=dataset.id,
        business_id=current_business.id,
        status=dataset.status,
        total_rows=report["total_rows"],
        duplicate_rows=report["duplicate_rows"],
        retained_rows=report["retained_rows"],
        removed_rows=report["removed_rows"],
        cleaning_report=report,
    )



@router.get(
    "/{business_id}/datasets",
    response_model=list[DatasetListItemResponse],
)
def list_business_datasets(
    business_id: int,
    current_business: Business = Depends(get_current_business),
    db: Session = Depends(get_db),
):
    datasets = (
        db.query(Dataset)
        .filter(Dataset.business_id == current_business.id)
        .order_by(Dataset.uploaded_at.desc())
        .all()
    )

    dataset_ids = [dataset.id for dataset in datasets]
    retained_by_dataset: dict[int, int] = {}
    if dataset_ids:
        processings = (
            db.query(DatasetProcessing.dataset_id, DatasetProcessing.retained_rows)
            .filter(
                DatasetProcessing.business_id == current_business.id,
                DatasetProcessing.dataset_id.in_(dataset_ids),
            )
            .all()
        )
        retained_by_dataset = {
            dataset_id: retained_rows
            for dataset_id, retained_rows in processings
        }

    return [
        DatasetListItemResponse(
            dataset_id=dataset.id,
            original_filename=dataset.original_filename,
            status=dataset.status,
            row_count=retained_by_dataset.get(dataset.id, dataset.row_count),
            date_column=dataset.date_column,
            product_column=dataset.product_column,
            quantity_column=dataset.quantity_column,
            error_message=None,
            uploaded_at=dataset.uploaded_at,
        )
        for dataset in datasets
    ]


@router.delete(
    "/{business_id}/datasets/{dataset_id}",
    response_model=DatasetDeleteResponse,
)
def delete_business_dataset(
    business_id: int,
    dataset_id: int,
    current_business: Business = Depends(require_business_owner),
    db: Session = Depends(get_db),
):
    dataset = (
        db.query(Dataset)
        .filter(
            Dataset.id == dataset_id,
            Dataset.business_id == current_business.id,
        )
        .first()
    )

    if dataset is None:
        raise HTTPException(
            status_code=404,
            detail="Dataset not found.",
        )

    processing_records = (
        db.query(DatasetProcessing)
        .filter(
            DatasetProcessing.dataset_id == dataset.id,
            DatasetProcessing.business_id == current_business.id,
        )
        .all()
    )

    file_refs_to_remove = [dataset.file_path]
    for record in processing_records:
        if record.processed_file_path:
            file_refs_to_remove.append(record.processed_file_path)

    try:
        for record in processing_records:
            db.delete(record)
        db.delete(dataset)
        db.commit()
    except Exception:
        db.rollback()
        raise

    for file_ref in file_refs_to_remove:
        try:
            delete_storage_object(file_ref)
        except (OSError, StorageError):
            pass

    return DatasetDeleteResponse(
        dataset_id=dataset_id,
        business_id=current_business.id,
        deleted=True,
    )