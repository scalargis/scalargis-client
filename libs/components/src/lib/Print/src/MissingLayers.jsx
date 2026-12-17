import React from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Group } from '@mantine/core';
import { IconAlertTriangle } from '@scalargis/ui';

const MAX_TITLES = 8;

/** The text that names the layers with no image in a print, or null when every service answered. */
export function missingLayersText(t, layers) {
  if (!layers?.length) return null;
  const titles = [...new Set(layers.map(l => l.legend ? `${l.title} (${t("printLegend", "legenda")})` : l.title))];
  const rest = titles.length - MAX_TITLES;
  const names = titles.slice(0, MAX_TITLES).join(', ') + (rest > 0 ? ' ' + t("printAndMore", "e mais {{total}}", { total: rest }) : '');
  return `${t("printMissingLayers", "Sem resposta do serviço")}: ${names}`;
}

/** Warning with the layers that have no image in a print. */
export default function MissingLayers({ layers, ...others }) {
  const { t } = useTranslation();
  const text = missingLayersText(t, layers);
  if (!text) return null;
  return (
    <Alert color="warning" py="xs" {...others}>
      <Group gap="xs" wrap="nowrap" align="flex-start">
        <IconAlertTriangle />
        <span style={{ overflowWrap: 'anywhere' }}>{text}</span>
      </Group>
    </Alert>
  );
}
