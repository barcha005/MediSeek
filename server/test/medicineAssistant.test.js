import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import express from 'express';
import test from 'node:test';
import { createCustomerRouter } from '../src/routes/customer.js';
import { errorHandler } from '../src/middleware/errors.js';
import { detectEmergencySymptoms, generateMedicineAssistantTurn } from '../src/services/medicineAssistant.js';

const completeIntake = {
  medicineName: 'Catalog medicine', strength: '10 mg', symptoms: 'A persistent headache', duration: 'Two days', ageGroup: 'ADULT',
  allergies: 'None known', conditions: 'None stated', currentMedications: 'None stated', pregnancyBreastfeeding: 'NOT_APPLICABLE', followUp: '', consent: true,
};

test('Gemini structured response is validated and cannot return a medicine alternative', async () => {
  let captured;
  const result = await generateMedicineAssistantTurn(completeIntake, {
    apiKey: 'test-only-key', model: 'test-model',
    generateContent: async (request) => { captured = request; return JSON.stringify({ followUpKeys: ['ALLERGIES_CLARIFY', 'NONE'] }); },
  });
  assert.equal(captured.model, 'test-model');
  assert.match(captured.input, /None known/);
  assert.equal(result.outcome, 'FOLLOW_UP_REQUIRED');
  assert.equal(result.alternatives.length, 0);
  assert.equal(result.clinicalSources.length, 0);
  assert.match(result.followUpQuestions[0], /allergies/);
});

test('assistant refuses to fabricate success when Gemini is not configured', async () => {
  await assert.rejects(generateMedicineAssistantTurn(completeIntake, { apiKey: '', model: '', generateContent: async () => '{}' }), { status: 503, code: 'ASSISTANT_NOT_CONFIGURED' });
});

test('invalid Gemini credentials produce a safe configuration error', async () => {
  await assert.rejects(generateMedicineAssistantTurn(completeIntake, { apiKey: 'test-only-key', model: 'test-model', generateContent: async () => { throw Object.assign(new Error('bad API key'), { status: 401 }); } }), { status: 503, code: 'ASSISTANT_CONFIGURATION_ERROR' });
});

test('Gemini quota and timeout failures are mapped without exposing provider details', async () => {
  await assert.rejects(generateMedicineAssistantTurn(completeIntake, { apiKey: 'test-only-key', model: 'test-model', generateContent: async () => { throw Object.assign(new Error('private provider text'), { status: 429 }); } }), (error) => error.status === 429 && error.code === 'ASSISTANT_RATE_LIMITED' && !error.message.includes('private provider text'));
  await assert.rejects(generateMedicineAssistantTurn(completeIntake, { apiKey: 'test-only-key', model: 'test-model', generateContent: async () => { throw Object.assign(new Error('request timeout'), { name: 'AbortError' }); } }), { status: 504, code: 'ASSISTANT_TIMEOUT' });
});

test('malformed or unsupported Gemini JSON is rejected', async () => {
  for (const raw of ['not json', '{"followUpKeys":["SUGGEST_MEDICINE"]}']) {
    await assert.rejects(generateMedicineAssistantTurn(completeIntake, { apiKey: 'test-only-key', model: 'test-model', generateContent: async () => raw }), { status: 502, code: 'ASSISTANT_INVALID_RESPONSE' });
  }
});

test('without clinical verification the assistant returns no suitable alternative', async () => {
  const result = await generateMedicineAssistantTurn(completeIntake, { apiKey: 'test-only-key', model: 'test-model', generateContent: async () => JSON.stringify({ followUpKeys: ['NONE'] }) });
  assert.equal(result.outcome, 'NO_SUITABLE_ALTERNATIVE');
  assert.equal(result.message, 'No suitable alternative could be safely verified. Please consult a licensed pharmacist or doctor.');
  assert.equal(result.alternativeCategory, 'NOT_VERIFIED');
  assert.deepEqual(result.alternatives, []);
  assert.match(result.verificationNotice, /No clinical medicine-information source is connected/);
});

test('emergency symptoms are recognized before any Gemini request', async () => {
  assert.equal(detectEmergencySymptoms('I have severe chest pain and difficulty breathing'), true);
  let generatorCalled = false;
  const testApp = express();
  testApp.use(express.json());
  testApp.use('/customer', createCustomerRouter({
    poolFactory: () => null,
    authenticate: (req, _res, next) => { req.user = { id: 'customer-id', role: 'CUSTOMER' }; next(); },
    authorize: (_req, _res, next) => next(),
    assistantGenerator: async () => { generatorCalled = true; throw new Error('must not call Gemini'); },
  }));
  testApp.use(errorHandler);
  const server = createServer(testApp);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/customer/medicine-assistant`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ symptoms: 'Severe chest pain and difficulty breathing' }) });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.outcome, 'EMERGENCY');
    assert.equal(body.alternatives.length, 0);
    assert.equal(generatorCalled, false);
  } finally { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
});

test('assistant requires context and privacy consent before sending intake to Gemini', async () => {
  let generatorCalled = false;
  const testApp = express();
  testApp.use(express.json());
  testApp.use('/customer', createCustomerRouter({
    poolFactory: () => null,
    authenticate: (req, _res, next) => { req.user = { id: 'customer-id', role: 'CUSTOMER' }; next(); },
    authorize: (_req, _res, next) => next(),
    assistantGenerator: async () => { generatorCalled = true; return {}; },
  }));
  testApp.use(errorHandler);
  const server = createServer(testApp);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const request = async (body) => fetch(`http://127.0.0.1:${server.address().port}/customer/medicine-assistant`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const incomplete = await request({ ...completeIntake, duration: '' });
    assert.equal(incomplete.status, 400);
    assert.equal((await incomplete.json()).error.code, 'INTAKE_INCOMPLETE');
    const noConsent = await request({ ...completeIntake, consent: false });
    assert.equal(noConsent.status, 400);
    assert.equal((await noConsent.json()).error.code, 'CONSENT_REQUIRED');
    assert.equal(generatorCalled, false);
  } finally { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
});
