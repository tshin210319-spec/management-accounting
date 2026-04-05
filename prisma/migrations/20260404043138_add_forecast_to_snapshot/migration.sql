/*
  Warnings:

  - Added the required column `forecast_amount` to the `snapshot_details` table without a default value. This is not possible if the table is not empty.
  - Added the required column `forecast_variance` to the `snapshot_details` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "snapshot_details" ADD COLUMN     "forecast_amount" DECIMAL(15,2) NOT NULL,
ADD COLUMN     "forecast_variance" DECIMAL(15,2) NOT NULL,
ADD COLUMN     "prev_forecast_amount" DECIMAL(15,2);
