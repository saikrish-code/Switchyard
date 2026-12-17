import * as configService from '../services/configService.js';
import * as flagService from '../services/flagService.js';

// Thin on purpose: read validated input, call a service, send the envelope.
const target = (req) => ({ project: req.project, flagKey: req.validated.params.flagKey });
const configTarget = (req) => ({ ...target(req), environmentKey: req.validated.params.envKey });
const changeMeta = ({ changed }) => ({ changed });

export async function listFlags(req, res) {
  const { items, meta } = await flagService.listFlags({
    project: req.project,
    query: req.validated.query,
  });
  res.json({ data: items, meta });
}

export async function createFlag(req, res) {
  const flag = await flagService.createFlag({
    project: req.project,
    actor: req.user,
    body: req.validated.body,
  });
  res.status(201).json({ data: flag });
}

export async function getFlag(req, res) {
  res.json({ data: await flagService.getFlagDetail(req.project.id, req.validated.params.flagKey) });
}

const flagChange = (service) => async (req, res) => {
  const result = await service({ ...target(req), actor: req.user, body: req.validated.body });
  res.json({ data: result.flag, meta: changeMeta(result) });
};
export const patchFlag = flagChange(flagService.patchFlag);
export const archiveFlag = flagChange(flagService.archiveFlag);
export const restoreFlag = flagChange(flagService.restoreFlag);

export async function getConfig(req, res) {
  res.json({ data: await configService.getConfig(configTarget(req)) });
}

const configChange = (service) => async (req, res) => {
  const result = await service({ ...configTarget(req), actor: req.user, body: req.validated.body });
  res.json({ data: result.config, meta: changeMeta(result) });
};
export const putConfig = configChange(configService.putConfig);
export const toggleConfig = configChange(configService.toggleConfig);
