# Medicine Finder and MediSeek AI assistant

## Medicine Finder

The feature lives inside the authenticated Customer Dashboard at `/account/find-medicine`. Suggestions come from currently listed PostgreSQL catalog records; nearby results require the exact catalog name, strength, and formulation, sufficient listed stock, a verified pharmacy, and an Admin-approved valid coordinate pair. Distance is calculated in PostgreSQL. A wider-area search expands the radius; no coordinate is stored. Manual city and area filters use existing pharmacy city/address fields.

## Assistant safety boundary

The server-only Gemini integration uses `@google/genai`, structured JSON, a strict Zod response validator, bounded timeout/retries, and a per-customer endpoint rate limit. The model can only select from a small set of follow-up question keys. Server-owned fixed copy is returned; model-generated medicine names, doses, diagnosis, interactions, contraindications, and substitutions are not accepted. Emergencies are detected server-side before a model call.

No clinical medicine-information source is connected, so generic equivalence and therapeutic alternatives are not verified or shown. DRAP's public product database is reference-only and explicitly says it is not intended for medicine guidance; its current public registry also carries a provisional-data disclaimer. DailyMed offers a read-only API for current US Structured Product Labeling, but it is not a Pakistan-specific clinical verification source. RxNorm provides a REST API and NLM says its non-proprietary RxNorm vocabulary generally needs no license for API access, but its terminology is U.S.-centric and contains few non-U.S. drugs. It can help with normalization, but does not establish Pakistan registration, therapeutic interchangeability, or patient-specific safety. None is integrated. A source needs regional suitability, permitted API use, and licensing review before it can support alternatives.

Patient intake stays in page memory and is not written to PostgreSQL. When a customer explicitly submits the form, the request sends those fields to the configured Gemini API. Sensitive request bodies are not logged by the application.

## Configuration

Set `GEMINI_API_KEY` and `GEMINI_MODEL` in the private server environment only. Without both values the API returns `ASSISTANT_NOT_CONFIGURED`; it does not simulate a model response. See `server/.env.example` for variable names.
