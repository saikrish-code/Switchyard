import { payloadEtag } from '../domain/compile.js';
import { etagMatches } from '../lib/etag.js';
import * as evaluationService from '../services/evaluationService.js';

export async function getFlags(req, res) {
  const payload = await evaluationService.compileForEnvironment(req.sdk.environment);
  const etag = payloadEtag(payload);

  // private: the payload holds targeting rules, so a shared cache must never keep it.
  // no-cache: a client may keep a copy but must ask again before using it, which is what 304 is for.
  res.set({ ETag: etag, 'Cache-Control': 'private, no-cache' });
  if (etagMatches(req.get('if-none-match'), etag)) return res.status(304).end();
  return res.json({ data: payload });
}

export async function evaluate(req, res) {
  const results = await evaluationService.sdkEvaluate(req.sdk.environment, req.validated.body);
  res.json({ data: results });
}
