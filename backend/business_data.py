from pathlib import Path

import pandas as pd
from fastapi import HTTPException
from sqlalchemy.orm import Session

from backend.models import Dataset, DatasetProcessing


def load_business_dataset(
    db: Session,
    business_id: int,
    dataset_id: int,
) -> pd.DataFrame:
    dataset = (
        db.query(Dataset)
        .filter(
            Dataset.id == dataset_id,
            Dataset.business_id == business_id,
        )
        .first()
    )

    if dataset is None:
        raise HTTPException(
            status_code=404,
            detail="Dataset not found.",
        )

    if dataset.status != "processed":
        raise HTTPException(
            status_code=409,
            detail="Dataset has not been processed.",
        )

    processing = (
        db.query(DatasetProcessing)
        .filter(
            DatasetProcessing.dataset_id == dataset_id,
            DatasetProcessing.business_id == business_id,
        )
        .first()
    )

    if processing is None:
        raise HTTPException(
            status_code=409,
            detail="Processed dataset is not available.",
        )

    processed_file = Path(processing.processed_file_path)

    if not processed_file.is_file():
        raise HTTPException(
            status_code=500,
            detail="Processed dataset file is missing.",
        )

    try:
        sales = pd.read_csv(
            processed_file,
            dtype={"StockCode": str},
            parse_dates=["InvoiceDate"],
        )
    except (OSError, ValueError, pd.errors.ParserError) as exc:
        raise HTTPException(
            status_code=500,
            detail="Could not load the processed dataset.",
        ) from exc

    required_columns = {"InvoiceDate", "StockCode", "UnitsSold"}

    if not required_columns.issubset(sales.columns):
        raise HTTPException(
            status_code=500,
            detail="Processed dataset has an invalid structure.",
        )

    return sales
