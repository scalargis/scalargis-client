import dataProvider from '../../../service/DataProvider';

const MATCHES = 50;
const LOOKUP = 200;

const list = (apiUrl, resource, filter, sortField, perPage) =>
  dataProvider(apiUrl + '/portal').getList(resource, {
    pagination: { page: 1, perPage },
    sort: { field: sortField, order: 'Asc' },
    filter,
    fields: 'total,items{id,code,title}'
  });

const byCode = (a, b) => String(a.code || '').localeCompare(String(b.code || ''), 'pt');

/** The prints or print groups whose code or title holds the text, sorted by code, and if the server has more. */
export const searchPrintRecords = async (apiUrl, resource, text) => {
  const results = await Promise.all([
    list(apiUrl, resource, { code: text }, 'code', MATCHES),
    list(apiUrl, resource, { title: text }, 'code', MATCHES)
  ]);
  const merged = new Map();
  results.forEach((r) => r.data.forEach((record) => merged.set(record.id, record)));
  return {
    records: [...merged.values()].sort(byCode),
    truncated: results.some((r) => r.total > MATCHES)
  };
};

/** The records of these ids in their order, from the known records or else from the server, or only { id } when the server has none. */
export const resolvePrintRecords = async (apiUrl, resource, ids, known) => {
  const byId = new Map(known.filter((record) => record.code != null).map((record) => [record.id, record]));
  const missing = [...new Set(ids.filter((id) => !byId.has(id)))];
  const chunks = [];
  for (let i = 0; i < missing.length; i += LOOKUP) chunks.push(missing.slice(i, i + LOOKUP));
  const results = await Promise.all(chunks.map((chunk) => list(apiUrl, resource, { id: chunk }, 'id', LOOKUP)));
  results.forEach((r) => r.data.forEach((record) => byId.set(record.id, record)));
  return ids.map((id) => byId.get(id) || { id });
};
