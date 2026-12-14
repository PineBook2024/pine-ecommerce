# ADR 0001: external integrations remain disabled until approved

Status: proposed, launch blocking. No merchant entity, provider account, fee policy, print contract or store-policy decision was supplied.

Payments: do not select a marketplace processor without validating legal entity/country, seller eligibility, USD/CAD settlement, cross-border transfers, refund/dispute liability and provider approval. Sandbox simulation must be explicitly identified and development/test only.

POD: Lulu and Bookvault are candidates, not selected providers. A verified API contract, print specifications, rights, shipping/cost/cancellation agreement and sandbox must precede activation.

Mobile: native digital purchasing stays unavailable until the chosen store-compliant flow is approved. Owned library and physical shopping are separate capabilities.

Pricing: explicit seller-controlled USD and CAD SKU prices, no implicit FX conversion. Production cost floors, commission basis, reserves, refund eligibility and tax/shipping responsibility remain unresolved. Development calculations cannot establish commercial policy.

Rights: require territory/format grants and private evidence; ISBN alone is insufficient.

Hosting: local implementation only in the supplied monorepo. Deployment target and domains unselected. No production publishing or real transfers are authorized by development verification.
