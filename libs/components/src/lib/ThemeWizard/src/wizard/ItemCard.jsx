import { useRef, useState } from 'react';
import { ActionIcon, Box, Group, Loader, Popover, Text } from '@mantine/core';
import 'primeicons/primeicons.css';

/** Sends an http URL through the map proxy when the page runs on https. */
export function viewableUrl(url, proxyUrl, isUrlAppOrigin) {
  const pageIsHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  if (!url || !pageIsHttps || !/^http:/i.test(url) || !proxyUrl || isUrlAppOrigin?.(url)) return url;
  return proxyUrl + encodeURIComponent(url);
}

/** Item title with an optional grey subtitle, a loader, and a popover that shows the description and the legend. */
export function ItemCard({ title, subtitle, description, legendUrl, busyLabel }) {

  const [opened, setOpened] = useState(false);
  const [legendFailed, setLegendFailed] = useState(false);
  const closeTimer = useRef();

  const open = () => {
    clearTimeout(closeTimer.current);
    setOpened(true);
  };

  const closeSoon = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpened(false), 100);
  };

  const showLegend = !!legendUrl && !legendFailed;
  const hasDetails = !!description || showLegend;

  return (
    <Box data-item-card style={{ flex: 1, minWidth: 0 }}>
      <Group gap="xs" justify="space-between" align="center" wrap="nowrap">
        <Text fz={14} lineClamp={2} style={{ flex: 1, minWidth: 0 }}>
          {title}
          {subtitle ? (
            <Text span c="dimmed" fz={12} ml={6} data-item-subtitle style={{ display: 'inline-block', maxWidth: '100%' }}>{subtitle}</Text>
          ) : null}
        </Text>

        {busyLabel ? <Loader size={12} aria-label={busyLabel} data-item-busy /> : null}

        {hasDetails ? (
          <Popover
            opened={opened}
            onChange={setOpened}
            width={260}
            position="bottom-end"
            withArrow
            shadow="md"
          >
            <Popover.Target>
              <ActionIcon
                size={16}
                variant="outline"
                color="gray"
                radius="xl"
                aria-label="Mostrar descrição"
                onPointerEnter={(e) => e.pointerType === 'mouse' && open()}
                onPointerLeave={(e) => e.pointerType === 'mouse' && closeSoon()}
                onClick={(e) => {
                  e.stopPropagation();
                  open();
                }}
              >
                <i className="pi pi-info" style={{ fontSize: 9 }} />
              </ActionIcon>
            </Popover.Target>

            <Popover.Dropdown
              onPointerEnter={(e) => e.pointerType === 'mouse' && open()}
              onPointerLeave={(e) => e.pointerType === 'mouse' && closeSoon()}
              onClick={(e) => e.stopPropagation()}
            >
              {description ? (
                <Text size="sm" style={{ maxHeight: 200, overflowY: 'auto', whiteSpace: 'pre-line' }}>{description}</Text>
              ) : null}
              {opened && showLegend ? (
                <Box mt={description ? 'xs' : 0}>
                  <img
                    data-item-legend
                    src={legendUrl}
                    alt=""
                    loading="lazy"
                    style={{ display: 'block', maxWidth: '100%', maxHeight: 160, objectFit: 'contain' }}
                    onError={() => setLegendFailed(true)}
                  />
                </Box>
              ) : null}
            </Popover.Dropdown>
          </Popover>
        ) : null}
      </Group>
    </Box>
  );
}
