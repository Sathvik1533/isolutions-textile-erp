-- Synthetic fake ERP "A": shaped like the outbox in V1-ARCHITECTURE-LOCK-PACK section 1.5. Not a real ERP table.
CREATE SCHEMA sync;
GO
CREATE TABLE sync.Outbox (
  Seq         bigint IDENTITY(1,1) NOT NULL,
  RV          rowversion NOT NULL,
  TenantId    uniqueidentifier NOT NULL,
  EntityType  varchar(40) NOT NULL,
  DocKey      varchar(80) NOT NULL,
  DocVersion  int NOT NULL,
  EventType   varchar(20) NOT NULL,
  SchemaVer   smallint NOT NULL,
  PayloadJson nvarchar(max) NOT NULL,
  CreatedUtc  datetime2(3) NOT NULL DEFAULT sysutcdatetime(),
  CONSTRAINT PK_Outbox PRIMARY KEY (Seq)
);
CREATE INDEX IX_Outbox_RV ON sync.Outbox (RV);
GO
CREATE TABLE dbo.Party (
  PartyId     uniqueidentifier NOT NULL CONSTRAINT PK_Party PRIMARY KEY,
  Name        nvarchar(200) NOT NULL,
  City        nvarchar(100) NULL,
  PinCode     varchar(10) NULL,
  CreditLimit decimal(18,2) NULL,
  IsActive    bit NOT NULL
);
ALTER TABLE dbo.Party ENABLE CHANGE_TRACKING;
CREATE TABLE dbo.AppUser (
  UserId            int NOT NULL CONSTRAINT PK_AppUser PRIMARY KEY,
  LoginName         nvarchar(100) NOT NULL,
  PasswordHash      varbinary(64) NULL,
  CredentialVersion int NOT NULL,
  IsActive          bit NOT NULL
);
ALTER TABLE dbo.AppUser ENABLE CHANGE_TRACKING;
CREATE TABLE dbo.UserCompany (
  UserId      int NOT NULL,
  CompanyCode varchar(10) NOT NULL,
  CanView     bit NOT NULL,
  CONSTRAINT PK_UserCompany PRIMARY KEY (UserId, CompanyCode)
);
ALTER TABLE dbo.UserCompany ENABLE CHANGE_TRACKING;
CREATE TABLE dbo.NoKey (Id int NOT NULL, Name nvarchar(10) NULL);
CREATE TABLE dbo.Untracked (Id int NOT NULL CONSTRAINT PK_Untracked PRIMARY KEY, Name nvarchar(10) NULL);
