import dataProvider from '../../../service/DataProvider';

const MATCHES = 100;

export const USER_PICKER_TEXTS = {
  label: 'Utilizadores',
  placeholder: 'Pesquisar por username ou nome',
  username: 'Username',
  name: 'Nome',
  noRecords: 'Não foram encontrados utilizadores.',
  truncated: 'Só aparecem os primeiros resultados. Escreva mais letras para restringir a lista.',
  range: '{{from}}–{{to}} de {{total}}'
};

const toUser = (u) => ({ id: u.id, username: u.username, name: u.name, active: u.active });

const byName = (a, b) => String(a.name || a.username || '').localeCompare(String(b.name || b.username || ''), 'pt');

const listUsers = (apiUrl, filter, perPage, page = 1) =>
  dataProvider(apiUrl + '/security').getList('users', {
    pagination: { page, perPage },
    sort: { field: 'name', order: 'Asc' },
    filter
  });

/** One page of the users whose username or name holds the query, with the count of all matches. */
export const searchUsers = async (apiUrl, query, page = 1, perPage = 10) => {
  const q = (query || '').trim();
  if (!q) {
    const r = await listUsers(apiUrl, {}, perPage, page);
    return { data: r.data.map(toUser), total: r.total };
  }
  const [byUsername, byFullName] = await Promise.all([
    listUsers(apiUrl, { username: q }, MATCHES),
    listUsers(apiUrl, { name: q }, MATCHES)
  ]);
  const merged = new Map();
  [...byUsername.data, ...byFullName.data].forEach((u) => merged.set(u.id, toUser(u)));
  const all = [...merged.values()].sort(byName);
  return {
    data: all.slice((page - 1) * perPage, page * perPage),
    total: all.length,
    truncated: byUsername.total > MATCHES || byFullName.total > MATCHES
  };
};

/** The user with this exact email, or null. */
export const findUserByEmail = async (apiUrl, email) => {
  if (!email) return null;
  const r = await listUsers(apiUrl, { email }, 10);
  const user = r.data.find((u) => (u.email || '').toLowerCase() === email.toLowerCase());
  return user ? toUser(user) : null;
};

/** The user with this id, or null. */
export const findUserById = async (apiUrl, id) => {
  if (id == null) return null;
  const r = await listUsers(apiUrl, { id }, 1);
  return r.data.length ? toUser(r.data[0]) : null;
};
