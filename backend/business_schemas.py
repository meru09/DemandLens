
from datetime import datetime
from typing import Literal
from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator



class BusinessMembershipResponse(BaseModel):
    business_id: int
    business_name: str
    role: str
    status: str = "APPROVED"


class BusinessCreateRequest(BaseModel):
    business_name: str = Field(min_length=2, max_length=150)

    @field_validator("business_name")
    @classmethod
    def normalize_business_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Business name must be at least 2 characters.")
        return cleaned


class BusinessJoinRequest(BaseModel):
    business_name: str = Field(min_length=2, max_length=150)

    @field_validator("business_name")
    @classmethod
    def normalize_business_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Business name must be at least 2 characters.")
        return cleaned


class BusinessUpdateRequest(BaseModel):
    business_name: str = Field(min_length=2, max_length=150)

    @field_validator("business_name")
    @classmethod
    def normalize_business_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Business name must be at least 2 characters.")
        return cleaned


class BusinessDetailResponse(BaseModel):
    business_id: int
    business_name: str
    created_at: datetime | None = None
    member_count: int = 0
    dataset_count: int = 0
    max_upload_size_bytes: int = 50 * 1024 * 1024
    allowed_extensions: list[str] = [".csv", ".xlsx"]


class BusinessMemberDetailResponse(BaseModel):
    user_id: int
    email: EmailStr
    role: str
    status: str = "APPROVED"
    created_at: datetime | None = None


class BusinessMemberAddRequest(BaseModel):
    email: EmailStr
    role: Literal["member", "owner"] = "member"

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value):
        if isinstance(value, str):
            return value.strip().lower()
        return value


class BusinessMemberRemoveResponse(BaseModel):
    business_id: int
    user_id: int
    removed: bool = True


class BusinessDeleteResponse(BaseModel):
    business_id: int
    deleted: bool = True


class DatasetUploadResponse(BaseModel):
    dataset_id: int
    business_id: int
    original_filename: str
    status: str
    uploaded_at: datetime


class DatasetPreviewResponse(BaseModel):
    dataset_id: int
    business_id: int
    original_filename: str
    columns: list[str]
    preview: list[dict[str, str]]
    sample_row_count: int


class DatasetMappingRequest(BaseModel):
    date_column: str
    product_column: str
    quantity_column: str

    @model_validator(mode="after")
    def validate_distinct_columns(self):
        columns = [
            self.date_column.strip(),
            self.product_column.strip(),
            self.quantity_column.strip(),
        ]

        if any(not column for column in columns):
            raise ValueError("Column names cannot be empty.")

        if len(columns) != len(set(columns)):
            raise ValueError("Date, product, and quantity must use different columns.")

        self.date_column, self.product_column, self.quantity_column = columns

        return self


class DatasetMappingResponse(BaseModel):
      dataset_id: int
      business_id: int
      date_column: str
      product_column: str
      quantity_column: str
      status: str



class DatasetProcessingResponse(BaseModel):
    dataset_id: int
    business_id: int
    status: str
    total_rows: int
    duplicate_rows: int = 0
    retained_rows: int
    removed_rows: int
    cleaning_report: dict


class DatasetListItemResponse(BaseModel):
    dataset_id: int
    original_filename: str
    status: str
    row_count: int | None = None
    date_column: str | None = None
    product_column: str | None = None
    quantity_column: str | None = None
    error_message: str | None = None
    uploaded_at: datetime


class DatasetDeleteResponse(BaseModel):
    dataset_id: int
    business_id: int
    deleted: bool = True
