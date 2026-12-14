import React, { cloneElement, useEffect, useMemo, useRef, useState } from 'react';
import { Input, Popover, Stack, Text, TextInput, type PopoverProps } from '@mantine/core';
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

/** One page of matches and the count of all matches. */
export type UserPickerResult = { data: UserPickerUser[]; total: number };

/** Props of the UserPicker recipe. */
export type UserPickerProps = {
  search: (query: string) => Promise<UserPickerResult>;
  onSelect: (user: UserPickerUser) => void;
  children: React.ReactElement<{ onClick?: (event: React.MouseEvent) => void }>;
  excludeIds?: number[];
  closeOnSelect?: boolean;
  label?: string;
  placeholder?: string;
  width?: PopoverProps['width'];
  position?: PopoverProps['position'];
  debounce?: number;
};

/** Popover that searches users on the server as the user types. */
export function UserPicker({
  search,
  onSelect,
  children,
  excludeIds,
  closeOnSelect = true,
  label,
  placeholder,
  width = 450,
  position = 'bottom-end',
  debounce = 300,
}: UserPickerProps) {
  const [opened, setOpened] = useState(false);
  const [query, setQuery] = useState('');
  const [debouncedQuery] = useDebouncedValue(query.trim(), debounce);
  const [result, setResult] = useState<UserPickerResult>({ data: [], total: 0 });
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    if (!opened) return;
    const id = ++requestId.current;
    setLoading(true);
    search(debouncedQuery)
      .then((r) => {
        if (id === requestId.current) setResult(r || { data: [], total: 0 });
      })
      .catch(() => {
        if (id === requestId.current) setResult({ data: [], total: 0 });
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [opened, debouncedQuery, search]);

  const records = useMemo(() => {
    const excluded = new Set(excludeIds || []);
    return result.data.filter((u) => !excluded.has(u.id));
  }, [result, excludeIds]);

  const columns = useMemo<DataGridColumn<UserPickerUser>[]>(
    () => [
      { accessor: 'username', title: uiText('userpicker.username', 'Username') },
      { accessor: 'name', title: uiText('userpicker.name', 'Name') },
    ],
    []
  );

  const target = cloneElement(children, {
    onClick: (event: React.MouseEvent) => {
      children.props.onClick?.(event);
      setOpened((o) => !o);
    },
  });

  const select = (user: UserPickerUser) => {
    onSelect(user);
    if (closeOnSelect) setOpened(false);
  };

  return (
    <Popover opened={opened} onChange={setOpened} width={width} position={position} shadow="md" withArrow trapFocus>
      <Popover.Target>{target}</Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <Input.Label>{label ?? uiText('userpicker.label', 'Users')}</Input.Label>
          <TextInput
            placeholder={placeholder ?? uiText('userpicker.placeholder', 'Search by username or name')}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
          <DataGrid
            idAccessor="id"
            records={records}
            columns={columns}
            fetching={loading}
            minHeight={records.length ? undefined : 150}
            onRowClick={({ record }) => select(record)}
            noRecordsText={uiText('userpicker.noRecords', 'No users found.')}
          />
          {result.total > result.data.length && (
            <Text size="xs" c="dimmed">
              {uiText('userpicker.more', 'Showing {{shown}} of {{total}}. Type more letters to narrow the list.', {
                shown: result.data.length,
                total: result.total,
              })}
            </Text>
          )}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
