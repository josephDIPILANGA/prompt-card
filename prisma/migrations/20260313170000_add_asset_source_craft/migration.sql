-- Add craft source for asset ledger debits related to champion creation
ALTER TYPE "AssetSource" ADD VALUE IF NOT EXISTS 'CRAFT';
