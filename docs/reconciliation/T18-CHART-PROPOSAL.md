# T18: the five approved charts

- **Status:** the five charts are **approved** (Sathvik, 21 Dec 2026). T18 itself is NOT STARTED; building it needs the M3 report APIs (#66–#71) merged and separate authorization.
- **Rules every chart follows:**
  - deterministic totals from the same stable snapshot as the report (#06), never AI-generated numbers;
  - the user's normal report permission controls who sees it;
  - built on synthetic fixtures now, swapped to the real Desktop ERP manifest later (T12).
- **No metric or formula is invented here.** Every calculation rule (how "outstanding" is computed, ageing bucket edges, stock valuation method, which documents count as "sent" and "received") must come from the ERP's existing report definitions or from Mama. Until then, each is listed as an open definition.
- All sample numbers are invented and illustrative only.

| # | Chart | Business question | Data needed (source report) | Who uses it | Sample use (invented numbers) | Open definitions to confirm before build |
|---|---|---|---|---|---|---|
| 1 | Sales trend | Is the business growing? | Sales bills (Grey, Finish, Piece Sales Bill) by date: metres and value | Owner, sales manager | "November ₹18.4 L vs ₹15.9 L last November; metres also up, so it is not only a price rise" | Value before or after GST; returns netted or not; period boundaries (calendar vs financial month) |
| 2 | Receivables ageing | Who owes money, and how old is it? | Outstanding receivables by party and bill date, as the ERP's outstanding report computes them | Owner, accounts | "Party A owes ₹3.1 L, ₹1.2 L of it in the oldest bucket" | Ageing bucket edges; age from bill date or due date; how advances and on-account receipts are treated (take from the ERP outstanding report) |
| 3 | Stock by quality | What is in the godown, and is it moving? | Stock position by quality, design and colour from the ERP stock report | Owner, godown in-charge | "Quality X: 8,450 m in stock" | Unit (metres, pieces or both); whether value is shown, and which valuation method the ERP uses |
| 4 | Fabric pending at dyeing and job houses | How much fabric is still with processors? | Issue To Dyeing / Issue To Job and Rec From Dyeing / Rec From Job, by processor (document names from `PRD.md`, Domain section) | Owner, production | "Dyeing house B: 2,700 m pending" | How shrinkage or process loss is handled; how pending is matched (per lot, per piece or in total); whether to show days pending |
| 5 | Agent-wise sales | Which agents bring business? | Sales bills grouped by agent: value and number of bills | Owner, accounts | "Agent C: ₹7.8 L from 36 bills" | Value basis (as in chart 1). **Commission is not included**: no approved commission formula exists |

**Before T18 starts:** each "open definition" above is answered from the ERP's existing report or by Mama, and mapped to the real tables through the ERP handoff (T12, `/erp-facts`).
