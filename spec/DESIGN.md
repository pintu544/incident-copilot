# DESIGN
Audience: on-call engineers. Reference language: incident.io / Rootly / PagerDuty (ranked evidence hypotheses, human sign-off), Sentry issue detail.
Dribbble refs: Vigil SOC https://dribbble.com/shots/27432797-Vigil-SOC-Dashboard ; ThreatLens https://dribbble.com/shots/27543906-ThreatLens-Enterprise-Cybersecurity-SaaS-Dashboard
Patterns (research): timeline is backbone; fact/hypothesis/action visually distinct; header answers what/severity/when/pending decision; no bento card wall — full-width stream + inspector.
Layout: dark ops theme, left input+trace stream (search→execute steps, 4xx→fix→retry quirk visible), right inspector: verdict, ranked hypotheses w/ evidence links, rollback card, copy triage text. Lucide icons, mono for SHAs/errors, severity color only on anomalies. Mobile stacked.
States: idle example-free (real repo presets labelled), running step checklist, partial-failure honest banners, empty = "no evidence found", never fake.
