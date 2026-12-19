-- Synthetic fake ERP "B": a different vendor's naming for the same ideas. Proves the connector is driven by settings.
CREATE SCHEMA erp;
GO
CREATE TABLE erp.EventQueue (
  QueueNo   bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_EventQueue PRIMARY KEY,
  RowVer    rowversion NOT NULL,
  Kind      varchar(40) NOT NULL,
  DocRef    varchar(80) NOT NULL,
  Rev       int NOT NULL,
  Action    varchar(20) NOT NULL,
  Fmt       smallint NOT NULL,
  Body      nvarchar(max) NOT NULL,
  CreatedAt datetime2(3) NOT NULL DEFAULT sysutcdatetime()
);
CREATE INDEX IX_EventQueue_RowVer ON erp.EventQueue (RowVer);
GO
CREATE TABLE erp.Customer (
  CustCode varchar(20) NOT NULL CONSTRAINT PK_Customer PRIMARY KEY,
  CustName nvarchar(200) NOT NULL,
  Phone    varchar(20) NULL
);
ALTER TABLE erp.Customer ENABLE CHANGE_TRACKING;
