import React, { cloneElement, useEffect, useMemo, useRef, useState } from 'react';
import { Group, Input, Pagination, Popover, Stack, Text, TextInput, type PopoverProps } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';

import { DataGrid, type DataGridColumn } from './DataGrid';
import { uiText } from './i18n';

/** A user row as the user search returns it. */
export type UserPickerUser = {
  id: number;
  username?: string | null;
  name?: string | null;
  active?: boolean | null;
};

/** One page of matches, the count of all matches, and whether the search stopped before the end. */
export type UserPickerResult = { data: UserPickerUser[]; total: number; truncated?: boolean };

/** Texts of the UserPicker; each one replaces the i18n default. */
export type UserPickerTexts = {
  label?: string;
  placeholder?: string;
  username?: string;
  name?: string;
  noRecords?: string;
  truncated?: string;
  range?: string;
};

/** Props of the UserPicker recipe. */
export type UserPickerProps = {
  search: (query: string, page: number, perPage: number) => Promise<UserPickerResult>;
  onSelect: (user: UserPickerUser) => void;
  children: React.ReactElement<{ onClick?: (event: React.MouseEvent) => void }>;
  excludeIds?: number[];
  closeOnSelect?: boolean;
  texts?: UserPickerTexts;
  perPage?: number;
  width?: PopoverProps['width'];
  position?: PopoverProps['position'];
  debounce?: number;
};

const EMPTY: UserPickerResult = { data: [], total: 0 };

const CHROME_HEIGHT = 190;

/** Popover that searches users on the server as the user types, with pages, inside the window. */
export function UserPicker({
  search,
  onSelect,
  children,
  excludeIds,
  closeOnSelect = true,
  texts,
  perPage = 10,
  width = 450,
  position = 'bottom-end',
  debounce = 300,
}: UserPickerProps) {
  const [opened, setOpened] = useState(false);
  const [query, setQuery] = useState('');
  const [debouncedQuery] = useDebouncedValue(query.trim(), debounce);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<UserPickerResult>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [freeHeight, setFreeHeight] = useState<number | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery]);

  useEffect(() => {
    if (!opened) return;
    const id = ++requestId.current;
    setLoading(true);
    search(debouncedQuery, page, perPage)
      .then((r) => {
        if (id === requestId.current) setResult(r || EMPTY);
      })
      .catch(() => {
        if (id === requestId.current) setResult(EMPTY);
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [opened, debouncedQuery, page, perPage, search]);

  const records = useMemo(() => {
    const excluded = new Set(excludeIds || []);
    return result.data.filter((u) => !excluded.has(u.id));
  }, [result, excludeIds]);

  const columns = useMemo<DataGridColumn<UserPickerUser>[]>(
    () => [
      { accessor: 'username', title: texts?.username ?? uiText('userpicker.username', 'Username') },
      { accessor: 'name', title: texts?.name ?? uiText('userpicker.name', 'Name') },
    ],
    [texts?.username, texts?.name]
  );

  const target = cloneElement(children, {
    onClick: (event: React.MouseEvent) => {
      children.props.onClick?.(event);
      setOpened((o) => !o);
    },
  });

  const pages = Math.max(1, Math.ceil(result.total / perPage));
  const from = result.total ? (page - 1) * perPage + 1 : 0;
  const to = Math.min(page * perPage, result.total);
  const range = (texts?.range ?? uiText('userpicker.range', '{{from}}–{{to}} of {{total}}', { from, to, total: result.total }))
    .replace('{{from}}', String(from))
    .replace('{{to}}', String(to))
    .replace('{{total}}', String(result.total));

  const select = (user: UserPickerUser) => {
    onSelect(user);
    if (closeOnSelect) setOpened(false);
  };

  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      width={width}
      position={position}
      shadow="md"
      withArrow
      trapFocus
      middlewares={{
        flip: true,
        shift: true,
        size: {
          padding: 8,
          apply: ({ availableWidth, availableHeight, elements }) => {
            elements.floating.style.maxWidth = `${availableWidth}px`;
            const h = Math.floor(availableHeight);
            setFreeHeight((cur) => (cur === h ? cur : h));
          },
        },
      }}
    >
      <Popover.Target>{target}</Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <Input.Label>{texts?.label ?? uiText('userpicker.label', 'Users')}</Input.Label>
          <TextInput
            placeholder={texts?.placeholder ?? uiText('userpicker.placeholder', 'Search by username or name')}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
          <DataGrid
            idAccessor="id"
            records={records}
            columns={columns}
            fetching={loading}
            minHeight={records.length ? undefined : 150}
            maxHeight={freeHeight ? Math.max(150, freeHeight - CHROME_HEIGHT) : undefined}
            onRowClick={({ record }) => select(record)}
            noRecordsText={texts?.noRecords ?? uiText('userpicker.noRecords', 'No users found.')}
          />
          {result.total > 0 && (
            <Group justify="space-between" wrap="wrap" gap="xs">
              <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>{range}</Text>
              <Pagination size="sm" total={pages} value={page} onChange={setPage} siblings={1} boundaries={1} gap={4} />
            </Group>
          )}
          {result.truncated && (
            <Text size="xs" c="dimmed">
              {texts?.truncated ?? uiText('userpicker.truncated', 'Only the first matches show. Type more letters to narrow the list.')}
            </Text>
          )}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
