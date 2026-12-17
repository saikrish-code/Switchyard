import * as auditService from '../services/auditService.js';
import * as configService from '../services/configService.js';

export async function listAudit(req, res) {
  const { items, meta } = await auditService.listAuditEvents({
    project: req.project,
    query: req.validated.query,
  });
  res.json({ data: items, meta });
}

export async function revertEvent(req, res) {
  const result = await configService.revertEvent({
    project: req.project,
    eventId: req.validated.params.eventId,
    actor: req.user,
    body: req.validated.body,
  });
  res.json({ data: result.config, meta: { changed: result.changed } });
}
