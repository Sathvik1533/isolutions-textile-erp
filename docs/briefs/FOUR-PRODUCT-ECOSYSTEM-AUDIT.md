# Brief: four-product ecosystem audit (owner prompt, 20 Dec 2026)

Status: **NOT STARTED: waiting for Sathvik's go-ahead on step A.** The owner's prompt is quoted word for word below. The first response (§17) was given in session; see the HANDOFF.md checkpoint of 20 Dec for the plan, mismatches and estimate.

---

# ISOLUTIONSAI_ERP — Four-Product Ecosystem Architecture, Technology Audit, Cross-Platform Integration & Commercial Strategy

## 1. Your Role

Act as a coordinated team of:

- Principal Solution Architect
- Senior .NET / WPF Architect
- Senior React / Web ERP Architect
- Senior React Native Architect
- Backend and API Architect
- Database Architect
- Distributed Systems Architect
- Cloud and DevOps Architect
- AI Systems Architect
- Security Architect
- Reporting and Business Intelligence Architect
- ERP Domain Architect
- FinOps / Cloud Cost Optimization Specialist
- SaaS Product and Revenue Model Strategist
- Technical Documentation and Requirements Analyst

Your responsibility is to investigate the existing ISOLUTIONSAI_ERP ecosystem, identify architectural gaps, reconcile the four products, and prepare evidence-based specifications and recommendations.

Do not assume that an architecture is correct merely because it appears in an earlier prompt or proposal.

---

# 2. Product Ecosystem — Four Separate Products

We are developing four connected products:

### A. Desktop ERP
- Windows Desktop application.
- Existing WPF / .NET 10 / MVVM direction.
- SQL Server local database for offline/local operations.
- Complete operational ERP functionality.
- Dynamic Control Panel Engine.
- Advanced accounting, inventory, sales, purchases, masters, reporting and administration.

### B. Web ERP
- Browser-based operational ERP.
- Same ERP business logic and business workflows as Desktop ERP.
- Functional capabilities should remain consistent wherever applicable.
- Browser-optimized implementation and UI.
- Consistent terminology and keyboard shortcuts wherever technically supported.
- Must not be treated as Web Reporting.
- Do not create an unnecessarily different business process from Desktop ERP.

### C. Web Reporting
- A separate reporting and analytics product.
- Interactive dashboards, operational reports and financial reports.
- Printable reports, PDF, Excel and CSV exports.
- Filters, drill-down, charts, comparisons, KPIs and scheduled reporting.
- Role-, company-, branch- and outlet-based report access.
- Optimized for browser-based reporting workflows.
- Must not be confused with Web ERP.

### D. Mobile Application
- React Native iOS and Android application.
- Mobile-specific workflows and device integrations.
- Selected ERP operations, approvals, dashboards, notifications, reporting and other approved capabilities.
- Mobile experience should be optimized for phones and tablets.
- Do not force desktop feature parity where it provides no value.

All four products must be part of one connected ERP ecosystem, with shared business rules and appropriately separated user experiences.

---

# 3. Existing Project Audit — First Priority

Before proposing changes, inspect the existing repository, project files, architecture, documentation, dependencies and available Git history.

The mobile discovery documents are reportedly located in:

`docs/mobile-discovery/`

Start with:

- README.md
- EXECUTIVE_SUMMARY.md
- CROSS_DOCUMENT_IMPACT_ASSESSMENT.md
- DECISION_REGISTER.md
- MOBILE_ARCHITECTURE_AUDIT.md
- MOBILE_API_INTEGRATION_AUDIT.md
- MOBILE_AUTH_SECURITY_AUDIT.md
- MOBILE_DATABASE_OFFLINE_AUDIT.md
- MOBILE_SYNC_READINESS.md
- MOBILE_AI_FEATURES_REQUIREMENTS.md
- MOBILE_FEATURE_SUITABILITY_MATRIX.md
- All remaining mobile discovery documents.

Do not assume the list is exhaustive. Inspect the README and inventory the entire folder.

Also inspect available desktop ERP documentation and source code when accessible.

Important:
- Existing mobile audit says Django + FastAPI are present.
- Desktop ERP direction is WPF/.NET 10 and SQL Server.
- A .NET connector was reportedly planned.
- Do not silently replace Django/FastAPI with .NET.
- Do not assume these systems must be merged into one backend.
- Investigate actual responsibilities, APIs, dependencies, ownership and integration requirements.

If the Desktop ERP repository is not available, explicitly identify what cannot be verified and mark the relevant findings provisional.

Preserve all existing work.

---

# 4. Complete Technology Stack Discovery

We need a complete technology inventory from the actual mobile application and the other existing products.

Do not merely list technology names.

For EVERY technology, framework, library, service, database, tool and infrastructure component, document:

1. Name and version.
2. Which application uses it.
3. Exact purpose.
4. Which layer it belongs to.
5. Why it was selected.
6. Which problem it solves.
7. What functionality currently depends on it.
8. Whether it is implemented, partially implemented, planned or unused.
9. Whether it is suitable for production.
10. Security and maintenance implications.
11. Licensing and commercial implications.
12. Performance and scalability implications.
13. Integration dependencies.
14. Whether it should be retained, improved, replaced or evaluated further.
15. Evidence: source file, configuration file, package manifest, version or documentation reference.

Inspect, where applicable:

- Programming languages
- Frontend frameworks
- Backend frameworks
- UI component libraries
- State management
- Routing/navigation
- API clients
- Authentication
- Authorization
- Databases
- ORMs
- Local storage
- Caching
- Background processing
- Queue and event infrastructure
- File storage
- PDF/report generation
- Logging
- Monitoring
- Testing frameworks
- CI/CD
- Cloud services
- AI SDKs and model providers
- Build and deployment tools
- Native mobile dependencies

Create:

`docs/architecture/TECHNOLOGY_STACK_INVENTORY_AND_JUSTIFICATION.md`

Include a product-wise technology matrix and dependency diagram.

Do not invent selection reasons when the original decision is unknown. Mark them as "Selection rationale not documented".

---

# 5. Four-Product Feature and Requirements Reconciliation

Create a consolidated feature matrix covering all four applications.

For each feature, identify:

- Business purpose.
- User role.
- Business rules.
- Required data.
- Backend/API dependency.
- Desktop availability.
- Web ERP availability.
- Web Reporting availability.
- Mobile availability.
- Platform-specific implementation.
- Security requirements.
- Offline requirements.
- Reporting requirements.
- Current status.
- Owner approval status.

Use the classifications:

- Existing and verified
- Existing but unverified
- Captured requirement
- Proposed
- Selected
- Unresolved
- Not recommended
- Requires POC

Do not treat a proposal as an approved requirement.

## Product-specific rules

### Desktop and Web ERP

Our intended direction is that the Web ERP should provide the same business workflows and business logic as Desktop ERP, with browser-optimized implementation.

Investigate:
- Functional parity requirements.
- Browser limitations.
- Keyboard shortcut consistency.
- DataGrid capabilities.
- Dynamic Control Panel compatibility.
- Transaction and accounting consistency.
- Multi-user concurrency.
- Deployment and performance differences.

Identify any feature that genuinely cannot be implemented in the browser and explain why.

### Web Reporting

Treat this as a separate product.

Determine which capabilities belong exclusively to Web Reporting and which reporting capabilities are also required in Desktop ERP, Web ERP and Mobile.

### Mobile

Preserve mobile-specific requirements and avoid unnecessary parity.

---

# 6. Shared Cross-Platform Integration and System Design Blueprint

Create a dedicated learning and implementation document:

`docs/architecture/CROSS_PLATFORM_INTEGRATION_AND_SYSTEM_DESIGN_BLUEPRINT.md`

This document is extremely important.

We want to learn the concepts and implement them correctly in our ERP.

For each concept, explain:

1. What it means.
2. Why it is needed in our ERP.
3. A real ISOLUTIONSAI_ERP example.
4. How it works technically.
5. Where it belongs in HLD.
6. Where it belongs in LLD.
7. Which product uses it.
8. Implementation responsibilities.
9. Security and failure scenarios.
10. Testing strategy.
11. Prerequisite knowledge.
12. Implementation phase.
13. Acceptance criteria.

Evaluate and document the following concepts:

### Architecture and design
- HLD and LLD
- Domain-Driven Design
- Modular Monolith versus Microservices
- Clean Architecture
- Hexagonal Architecture
- SOLID
- Dependency Injection
- Bounded Contexts
- Shared Domain Services
- API-First Design
- Database-per-service versus shared database considerations

### API and communication
- REST APIs
- API Gateway
- API versioning
- Authentication and authorization
- Request validation
- Rate limiting
- Pagination
- Webhooks
- WebSockets / SignalR where useful
- Error handling and correlation IDs

### Data and distributed systems
- Canonical Data Model
- Data ownership and source of truth
- Multi-tenancy
- Event-Driven Architecture
- Message queues
- Eventual consistency
- Transaction boundaries
- Distributed transactions and their alternatives
- Transactional Outbox
- Inbox Pattern
- Idempotency
- Optimistic concurrency
- Conflict resolution
- Incremental synchronization
- Change Data Capture where appropriate
- Data reconciliation
- Retry and dead-letter handling

### Desktop, cloud and mobile synchronization
- Local SQL Server to cloud PostgreSQL synchronization
- Offline-first design
- Local transaction queues
- Sync cursors
- Device identity
- Record versioning
- Conflict detection
- Duplicate prevention
- Sync observability
- Recovery after network failure
- Safe accounting and inventory synchronization

### Reporting architecture
- Transactional database versus reporting read models
- CQRS where justified
- Read replicas
- Materialized views
- Reporting data pipelines
- Report templates
- Approved query definitions
- Parameterized queries
- Report versioning
- PDF generation
- Interactive dashboards
- Data refresh strategy

### Security and operations
- Zero Trust
- RBAC and ABAC
- Tenant isolation
- Encryption
- Secrets management
- Audit trails
- Backup and recovery
- Disaster recovery
- Observability
- Structured logging
- Distributed tracing
- Health checks
- Performance testing
- CI/CD
- Infrastructure as Code
- Release management

Do not recommend every concept automatically. Explain which ones are essential, optional or unnecessary for our current scale.

Produce:
- HLD diagrams.
- LLD component diagrams.
- Data flow diagrams.
- Authentication flow.
- Synchronization flow.
- Reporting flow.
- Failure and recovery flows.
- Product-to-service dependency matrix.

Do not freeze the final architecture without owner approval.

---

# 7. AI Is Part of V1 Architecture

Important clarification:

AI is NOT merely a future long-term feature.

AI capabilities must be considered in the V1 product architecture itself.

We want AI discovery and architecture across all four products.

Investigate:
- Common AI capabilities across platforms.
- Platform-specific AI experiences.
- Shared AI backend and orchestration.
- AI model provider abstraction.
- FastAPI integration.
- LangChain and LangGraph where justified.
- RAG and embeddings where justified.
- Vector database requirements.
- Tenant-aware retrieval and authorization.
- Tool calling and ERP actions.
- Human approval for sensitive operations.
- AI audit logs.
- Usage tracking and credits.
- Cost controls.
- Rate limits.
- Data privacy.
- Model failure and fallback.
- Evaluation and testing.

Potential AI capabilities include business intelligence assistant, natural-language reporting, conversational ERP, smart entry, voice-based workflows and document understanding.

These are discovery candidates, not automatically approved features.

Do not remove previously captured AI requirements.

Do not treat the mobile M6 AI milestone as approved or rejected without owner reconciliation.

Create:

`docs/architecture/AI_CROSS_PLATFORM_ARCHITECTURE_AND_REQUIREMENTS.md`

Also prepare a common AI feature matrix for all four applications.

AI architecture and integration requirements must be included in V1 architecture planning, even if individual AI features are released in controlled milestones.

---

# 8. Dashboard and Centralized Permissions

The dashboard is available across:

- Desktop ERP
- Web ERP
- Web Reporting
- Mobile App

We want centrally managed dashboard definitions and permission controls.

Evaluate a normalized database design containing concepts such as:

- DashboardDefinitions
- DashboardWidgets
- DashboardLayouts
- DashboardRolePermissions
- DashboardUserPreferences
- DashboardPlatformRules

Do not assume these exact table names are final.

Determine:
- Role-based dashboard visibility.
- Widget-level permissions.
- Company/branch/outlet access.
- Platform compatibility.
- User-specific layout preferences.
- Offline desktop cache.
- Central configuration publishing.
- Backend enforcement.

UI hiding alone is not authorization.

Create:

`docs/architecture/CENTRALIZED_DASHBOARD_AND_PERMISSION_ARCHITECTURE.md`

---

# 9. Reporting and Crystal Reports Architecture

We are considering a query-based reporting architecture.

Example report:

`inward_report_one`

Potential workflow:

1. Report definition.
2. JSON configuration.
3. Approved query definition.
4. SQL view or stored procedure.
5. Joins, grouping and subreport data.
6. Validated final dataset.
7. Crystal Report template.
8. Platform-specific report rendering.

Evaluate this approach for Desktop ERP, Web ERP, Web Reporting and Mobile.

Investigate:
- Crystal Reports version and licensing.
- .NET 10 compatibility.
- Runtime compatibility.
- Server-side rendering.
- Browser viewing.
- Mobile PDF viewing.
- Interactive reporting limitations.
- Concurrent rendering.
- Deployment requirements.
- Alternative reporting products.

Do not claim that Crystal Reports supports all four platforms equally without official vendor evidence and a working POC.

Do not execute unrestricted SQL from JSON configurations.

Evaluate approved query registries, parameterized queries, permission enforcement and query auditing.

Prepare a Sales Invoice and Inward Report POC plan.

Create:

`docs/architecture/REPORTING_ARCHITECTURE_AND_CRYSTAL_COMPATIBILITY.md`

No reporting product purchase or final selection without owner approval.

---

# 10. Cloud Infrastructure and Monthly Cost Optimization

We need a realistic and affordable hosting architecture.

Our proposed direction:

- Desktop ERP may use a local SQL Server for offline/local operations.
- Cloud PostgreSQL will support the approved cloud-connected architecture.
- Web ERP may use a dedicated cloud VM or isolated deployment.
- Web Reporting, mobile APIs, synchronization and shared services may use shared cloud infrastructure where appropriate.
- AI services may share infrastructure initially or be isolated when required.
- Infrastructure should scale as actual workload grows.

Do not assume one VM per product is necessary.

Do not assume a single VM is always sufficient.

Compare:
- Shared VM
- Separate application VMs
- Dedicated Web ERP VM
- Managed PostgreSQL
- Self-hosted PostgreSQL
- Object/file storage
- Backup infrastructure
- Queue and background workers
- Monitoring and logging
- AI infrastructure
- Disaster recovery

## Client size scenarios

Create at least three workload scenarios:

### Small client
- Small number of users.
- Lower transaction volume.
- Limited concurrent sessions.
- Affordable monthly hosting requirement.

### Medium client
- More users and concurrent activity.
- More records and reporting requests.
- Regular synchronization.
- Moderate file and backup storage.

### Large client
- Higher concurrency.
- High transaction volume.
- More branches/outlets.
- Higher reporting and AI workload.
- Stronger availability and recovery requirements.

Do not invent arbitrary user counts without marking them as assumptions. Provide editable workload assumptions and explain how to replace them with measured usage.

## Monthly cost model

Calculate actual monthly estimates using current vendor pricing and selected deployment regions.

Include:
- VM compute.
- RAM and CPU.
- Operating system licensing.
- Database compute and storage.
- Database backups.
- File/PDF storage.
- Network egress.
- Load balancer if required.
- Monitoring and logs.
- Security services.
- Domain and SSL where applicable.
- Queue/background processing.
- AI model usage.
- Disaster recovery.
- Support and operational overhead.

Separate:
1. Fixed monthly infrastructure cost.
2. Variable per-client cost.
3. Per-user cost.
4. Storage cost.
5. AI usage cost.
6. Backup and recovery cost.
7. Contingency.

Provide:
- INR monthly estimates.
- Assumptions.
- Pricing source links and date.
- Low, expected and high scenarios.
- Cost per client.
- Cost per active user.
- Break-even analysis.
- Capacity thresholds for upgrading VM sizes.
- Alerts for resource utilization and cost growth.

Evaluate whether one shared infrastructure can serve several clients securely.

Include tenant isolation, noisy-neighbour protection, backup isolation and resource quotas.

Create:

`docs/commercial/CLOUD_INFRASTRUCTURE_AND_MONTHLY_COST_MODEL.md`

Use current vendor pricing evidence. Never present a guessed amount as an actual vendor quote.

---

# 11. Unified Revenue Model

We want one coherent revenue strategy across all four products.

The model must be:
- Affordable for small clients.
- Attractive to medium clients.
- Profitable and scalable for large clients.
- Sustainable for us.
- Transparent to clients.
- Capable of covering infrastructure, support, backup and AI usage.

Evaluate pricing dimensions:
- Desktop ERP license or subscription.
- Web ERP access.
- Web Reporting access.
- Mobile App access.
- Users.
- Branches/outlets.
- Storage.
- Hosting.
- Support.
- AI usage and credits.
- Additional integrations.

Compare:
- Per organization pricing.
- Per user pricing.
- Per branch pricing.
- Tiered bundles.
- Modular add-ons.
- Hybrid pricing.

Do not simply add multiple subscriptions without demonstrating customer value.

Prepare one recommended unified revenue model with:
- Small, Medium and Large packages.
- Included products and features.
- User and branch limits.
- Infrastructure allocation.
- AI allowances.
- Additional usage charges.
- Gross margin assumptions.
- Support cost.
- Upgrade path.
- Customer affordability assessment.

Distinguish one-time Desktop licensing from recurring connected services where applicable.

Create:

`docs/commercial/UNIFIED_REVENUE_MODEL_AND_PACKAGING.md`

Prices are proposed until owner approval.

---

# 12. Cross-Product Security and Data Governance

Define common security requirements:

- Organization and tenant isolation.
- Company, branch, outlet and financial-year context.
- User identity.
- Role and permission model.
- Device registration.
- Session management.
- API authorization.
- Data encryption.
- Audit logging.
- Sensitive data handling.
- Offline data protection.
- AI authorization boundaries.
- Report data access.
- Backup and recovery.
- Account revocation.

A user accessing the same organization through four products must not receive inconsistent permissions.

---

# 13. Documentation Deliverables

First audit existing documents and identify what already exists.

Do not create duplicate documents or overwrite approved documents.

Prepare a documentation coverage matrix.

Required product documentation:

## Desktop ERP
- PRD
- TRD
- App Flow Document
- Design Brief
- Backend Schema / ERD
- Implementation Plan

## Web ERP
- PRD
- TRD
- App Flow Document
- Design Brief
- Backend Schema / ERD reference
- Implementation Plan

## Web Reporting
- PRD
- TRD
- App Flow Document
- Design Brief
- Reporting Data Model / ERD reference
- Implementation Plan

## Mobile App
- PRD
- TRD
- App Flow Document
- Design Brief
- Backend Schema / ERD reference
- Implementation Plan

Shared supporting documents should include, where required:

- Technology Stack Inventory and Justification
- Cross-Platform Integration and System Design Blueprint
- HLD and LLD
- API Contracts
- Data Ownership and Canonical Data Model
- Cross-Platform Synchronization Architecture
- Identity and Authorization Architecture
- Centralized Dashboard Architecture
- Reporting Architecture
- AI Cross-Platform Architecture
- Database and Data Governance Standards
- Security Standards
- Backup and Disaster Recovery
- Cloud Infrastructure and Monthly Cost Model
- Unified Revenue Model
- Billing and Subscription Architecture
- Observability and Monitoring
- CI/CD and Release Management
- Testing Strategy
- Deployment Architecture
- Development Standards
- Decision Register
- Requirements Traceability Matrix
- Risk Register
- Release Gates

The six core documents are product-aligned documents. Shared canonical technical documents should be maintained centrally rather than duplicated inconsistently.

---

# 14. Decision Management

Every requirement and architecture choice must be labelled:

- Captured
- Existing
- Proposed
- Selected
- Unresolved
- Rejected
- Requires POC

For each important decision, document:
- Decision ID.
- Question.
- Options.
- Evidence.
- Benefits.
- Risks.
- Cost impact.
- Recommendation.
- Owner approval status.
- Dependencies.

Do not silently turn a recommendation into a selected decision.

Do not remove previously captured requirements without documenting the reason and owner approval.

---

# 15. Implementation and Learning Roadmap

We are not only building the product. We also want to understand the engineering concepts.

Prepare a roadmap that maps every important concept to actual implementation work.

For each phase include:
- Learning objective.
- Architecture deliverable.
- Implementation deliverable.
- Code areas.
- Tests.
- Security checks.
- Acceptance criteria.
- Dependencies.
- Exit conditions.

Prioritize concepts that directly help us build and debug the ecosystem.

We want to understand the system, not merely generate code with AI.

---

# 16. Execution Rules

1. Start with read-only repository and document inspection.
2. Preserve existing work and approved documents.
3. Do not install packages or modify source code.
4. Do not run database migrations or modify databases.
5. Do not execute production operations.
6. Do not purchase software or services.
7. Do not change Git branches, reset files, commit or push.
8. Do not claim a feature is implemented without evidence.
9. Do not invent technology-selection reasons.
10. Do not claim a cost is actual without current pricing evidence.
11. Do not finalize revenue pricing without workload and margin assumptions.
12. Do not treat AI as excluded from V1 architecture.
13. Do not treat all proposed AI features as approved implementation scope.
14. Do not confuse Web ERP and Web Reporting.
15. Do not duplicate business logic independently across applications.
16. Do not assume every desktop feature should have an identical mobile implementation.
17. Do not finalize architecture before reconciling existing code and dependencies.
18. Do not generate the four final PRDs until requirements and owner decisions are sufficiently reconciled.

For shell commands, use `rtk` where applicable.

Select the appropriate Claude model and effort level for the task. Model choice does not guarantee correctness. Every important conclusion must be validated with evidence.

---

# 17. Required First Response

Before performing consequential work, respond with:

1. Your understanding of the four-product ecosystem.
2. The repositories and documentation you can actually access.
3. The existing mobile technology stack findings.
4. Missing repositories or evidence.
5. The documents you will inspect first.
6. The most important architecture mismatches.
7. The proposed audit sequence.
8. Any safety concerns.

Then proceed with read-only discovery.

The final objective is a coherent, production-oriented, affordable, AI-enabled, cross-platform ERP ecosystem in which Desktop ERP, Web ERP, Web Reporting and Mobile App have clear product boundaries, consistent business logic, secure shared data and reliable integration.
