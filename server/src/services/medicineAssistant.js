import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

export const assistantQuestionKeys = [
  'ALLERGIES_CLARIFY',
  'CONDITIONS_CLARIFY',
  'CURRENT_MEDICATIONS',
  'PRESCRIPTION_CONTEXT',
  'NONE',
];

const modelReplySchema = z.object({
  followUpKeys: z.array(z.enum(assistantQuestionKeys)).max(3),
}).strict();

export const followUpQuestionText = {
  ALLERGIES_CLARIFY: 'Could you clarify any known medicine allergies, or say “none known” or “not sure”?',
  CONDITIONS_CLARIFY: 'Is there a health condition you think may be relevant, or would you prefer not to share?',
  CURRENT_MEDICATIONS: 'Are you taking any other medicines that a pharmacist should review for interactions, or would you prefer not to share?',
  PRESCRIPTION_CONTEXT: 'Was the requested medicine prescribed for you? Please do not stop or change prescribed treatment based on this chat.',
};

const modelJsonSchema = {
  type: 'object',
  properties: {
    followUpKeys: { type: 'array', items: { type: 'string', enum: assistantQuestionKeys }, maxItems: 3 },
  },
  required: ['followUpKeys'],
  additionalProperties: false,
};

function normalizeProviderError(error) {
  const status = Number(error?.status || error?.statusCode || error?.response?.status);
  if (status === 429 || /quota|resource exhausted/i.test(String(error?.message || ''))) {
    return Object.assign(new Error('The assistant is temporarily at its usage limit. Try again later or contact a licensed pharmacist.'), { status: 429, code: 'ASSISTANT_RATE_LIMITED' });
  }
  if (status === 400 || status === 401 || status === 403 || /api key/i.test(String(error?.message || ''))) {
    return Object.assign(new Error('The assistant service is not configured correctly.'), { status: 503, code: 'ASSISTANT_CONFIGURATION_ERROR' });
  }
  if (status === 504 || error?.name === 'AbortError' || /timeout|timed out/i.test(String(error?.message || ''))) {
    return Object.assign(new Error('The assistant took too long to respond. Please try again.'), { status: 504, code: 'ASSISTANT_TIMEOUT' });
  }
  return Object.assign(new Error('The assistant service is unavailable. No alternative was generated.'), { status: 502, code: 'ASSISTANT_UPSTREAM_ERROR' });
}

export async function generateMedicineAssistantTurn(intake, {
  apiKey = process.env.GEMINI_API_KEY,
  model = process.env.GEMINI_MODEL,
  generateContent,
} = {}) {
  if (!apiKey || !model) {
    throw Object.assign(new Error('The MediSeek AI assistant is not configured yet. No alternative was generated.'), { status: 503, code: 'ASSISTANT_NOT_CONFIGURED' });
  }

  const input = [
    'Select only follow-up question keys that are medically relevant and still unanswered from this intake.',
    'Do not diagnose, recommend, name, compare, or substitute medicines. Do not provide dosage, interaction facts, contraindications, or treatment instructions.',
    'Do not infer safety from missing information. If none is needed, return NONE. Output only the requested JSON object.',
    JSON.stringify(intake),
  ].join('\n\n');

  let rawText;
  try {
    if (generateContent) {
      rawText = await generateContent({ model, input, responseSchema: modelJsonSchema, timeout: 8000 });
    } else {
      const ai = new GoogleGenAI({ apiKey, timeout: 8000, maxRetries: 0 });
      const response = await ai.models.generateContent({
        model,
        contents: input,
        config: { responseMimeType: 'application/json', responseJsonSchema: modelJsonSchema, maxOutputTokens: 120 },
      });
      rawText = response.text;
    }
  } catch (error) {
    throw normalizeProviderError(error);
  }

  let parsedJson;
  try {
    parsedJson = typeof rawText === 'string' ? JSON.parse(rawText) : rawText;
  } catch {
    throw Object.assign(new Error('The assistant returned an unreadable response. No alternative was generated.'), { status: 502, code: 'ASSISTANT_INVALID_RESPONSE' });
  }
  const parsed = modelReplySchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw Object.assign(new Error('The assistant returned an unsupported response. No alternative was generated.'), { status: 502, code: 'ASSISTANT_INVALID_RESPONSE' });
  }
  const followUpQuestions = [...new Set(parsed.data.followUpKeys)].filter((key) => key !== 'NONE').map((key) => followUpQuestionText[key]);
  return {
    outcome: followUpQuestions.length ? 'FOLLOW_UP_REQUIRED' : 'NO_SUITABLE_ALTERNATIVE',
    followUpQuestions,
    message: followUpQuestions.length
      ? 'I need a little more context before I can respond. These questions do not establish a diagnosis or verify a medicine alternative.'
      : 'No suitable alternative could be safely verified. Please consult a licensed pharmacist or doctor.',
    alternativeCategory: 'NOT_VERIFIED',
    alternatives: [],
    clinicalSources: [],
    safetyNotes: [
      'MediSeek has not verified allergies, contraindications, interactions, side effects, or pregnancy and breastfeeding precautions for this medicine.',
      'Do not start, stop, or replace prescribed treatment based on this assistant. Ask a licensed pharmacist or doctor to review your situation.',
      ...(intake.allergies && !/^none( known)?$/i.test(intake.allergies.trim()) ? ['You shared allergy information. Tell a licensed pharmacist or doctor before taking a new medicine.'] : []),
      ...(intake.currentMedications && !/^none( stated| known)?$/i.test(intake.currentMedications.trim()) ? ['You shared current medicine information. A licensed professional should review it for possible interactions.'] : []),
      ...(['PREGNANT', 'BREASTFEEDING'].includes(intake.pregnancyBreastfeeding) ? ['You indicated pregnancy or breastfeeding. Ask a licensed pharmacist or doctor before taking or changing any medicine.'] : []),
    ],
    verificationNotice: 'No clinical medicine-information source is connected to MediSeek. Gemini is not used to verify alternatives or clinical facts.',
  };
}

export function emergencyResponse() {
  return {
    outcome: 'EMERGENCY',
    followUpQuestions: [],
    message: 'These symptoms may need urgent medical attention. Call your local emergency number or go to the nearest emergency department now. Do not wait for this chat or try a medicine alternative.',
    alternativeCategory: 'NOT_VERIFIED',
    alternatives: [],
    clinicalSources: [],
    safetyNotes: ['Do not delay emergency care to use this chat.'],
    verificationNotice: 'No clinical medicine-information source is connected to MediSeek.',
  };
}

export function detectEmergencySymptoms(value) {
  const text = String(value || '').toLowerCase();
  return /\b(can(?:not|'t) breathe|difficulty breathing|trouble breathing|severe chest pain|chest pain with breathlessness|unconscious|loss of consciousness|fainted and not waking|face droop(?:ing)?|slurred speech|one[- ]sided weakness|severe allergic reaction|anaphylaxis|throat swelling|swelling of (?:the )?(?:tongue|lips|throat)|severe bleeding|uncontrolled bleeding)\b/.test(text);
}
