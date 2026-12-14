import dataProvider from '../../../service/DataProvider';

const PAGE = 20;

const toUser = (u) => ({ id: u.id, username: u.username, name: u.name, active: u.active });

const byName = (a, b) => String(a.name || a.username || '').localeCompare(String(b.name || b.username || ''), 'pt');

const listUsers = (apiUrl, filter, perPage = PAGE) =>
  dataProvider(apiUrl + '/security').getList('users', {
    pagination: { page: 1, perPage },
    sort: { field: 'name', order: 'Asc' },
    filter
  });

/** Users whose username or name holds the query, at most 20, with the count of all matches. */
export const searchUsers = async (apiUrl, query) => {
  const q = (query || '').trim();
  if (!q) {
    const r = await listUsers(apiUrl, {});
    return { data: r.data.map(toUser), total: r.total };
  }
  const [byUsername, byFullName] = await Promise.all([
    listUsers(apiUrl, { username: q }),
    listUsers(apiUrl, { name: q })
  ]);
  const merged = new Map();
  [...byUsername.data, ...byFullName.data].forEach((u) => merged.set(u.id, toUser(u)));
  const data = [...merged.values()].sort(byName).slice(0, PAGE);
  return { data, total: Math.max(byUsername.total, byFullName.total, merged.size) };
};

/** The user with this exact email, or null. */
export const findUserByEmail = async (apiUrl, email) => {
  if (!email) return null;
  const r = await listUsers(apiUrl, { email });
  const user = r.data.find((u) => (u.email || '').toLowerCase() === email.toLowerCase());
  return user ? toUser(user) : null;
};

/** The user with this id, or null. */
export const findUserById = async (apiUrl, id) => {
  if (id == null) return null;
  const r = await listUsers(apiUrl, { id }, 1);
  return r.data.length ? toUser(r.data[0]) : null;
};
