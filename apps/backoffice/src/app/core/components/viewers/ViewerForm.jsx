import React, { useCallback, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { connect } from 'react-redux';
import { useForm, Controller } from 'react-hook-form';
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Checkbox,
  Grid,
  Group,
  Input,
  LoadingOverlay,
  MultiSelect,
  Paper,
  Stack,
  Switch,
  Tabs,
  TagsInput,
  Text,
  TextInput,
} from '@mantine/core';
import { findUnknownKeys, getViewerConfigSchema, validateViewerConfig, describeViewerConfigFault } from '@scalargis/components';
import { CodeEditor, jsonPointerRange, UserPicker, notify, IconX, IconAlertTriangle, IconUndo, IconRefresh, IconSearch, IconArrowLeft, IconSave, IconHome, IconCog, IconPrint, IconHistory, IconFileEdit, IconPlus } from '@scalargis/ui';

import AppContext from '../../../AppContext';
import { componentSchemas } from './outsideComponentSchemas';
import { searchUsers, findUserByEmail, findUserById, USER_PICKER_TEXTS } from '../common/searchUsers';
import dataProvider from '../../../service/DataProvider';
import { useRecordNavigation } from '../common/useRecord';
import { useChangeSummary } from '../common/ChangeSummary';
import { useRecordHistory } from '../common/RecordHistory';
import { isAdmin, isAdminOrManager } from '../../utils';

import PrintGroupChildsEditor from "../common/PrintGroupChildsEditor";
import PageSection from '../common/PageSection';
import ViewerFormView from './ViewerFormView';
import SharedLayerPicker, { unknownSharedCodes, useSharedLibrary } from './SharedLayerPicker';
import { sharedCodes } from './viewerLayerTree';

// Inactive tabs stay mounted (so editor state and history survive a tab
// switch) but are hidden off-flow. We deliberately do NOT use display:none:
// a display:none editor is dropped from layout, so on the first reveal
// CodeMirror re-measures its gutter and the line-number column snaps width
// for one frame (a visible "1,2,3" twitch). Keeping the editor laid out at
// full width with height:0 leaves the gutter measured, so revealing a tab
// just grows the height with no reflow. The form is position:relative so
// these absolutely-positioned hidden cards don't escape it.
const HIDDEN = {
  position: 'absolute',
  top: 0,
  left: 0,
  width: '100%',
  height: 0,
  overflow: 'hidden',
  visibility: 'hidden',
  pointerEvents: 'none',
};

const VIEWER_CONFIG_SCHEMA = getViewerConfigSchema(componentSchemas);

/** Returns the schema diagnostics of the viewer config text, or none when the text is not valid JSON. */
function viewerConfigDiagnostics(view) {
  let config;
  try {
    config = JSON.parse(view.state.doc.toString());
  } catch (e) {
    return [];
  }
  const out = [];
  const seen = new Set();
  for (const fault of validateViewerConfig(config, VIEWER_CONFIG_SCHEMA).faults) {
    const range = jsonPointerRange(view.state, fault.pointer) || { from: 0, to: Math.min(1, view.state.doc.length) };
    const message = describeViewerConfigFault(fault);
    const key = `${range.from}:${message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ from: range.from, to: range.to, severity: 'warning', source: 'Esquema', message });
  }
  for (const unknown of findUnknownKeys(config, componentSchemas)) {
    const range = jsonPointerRange(view.state, unknown.pointer, { key: true });
    if (range) out.push({ from: range.from, to: range.to, severity: 'info', source: 'Esquema', message: `Chave "${unknown.key}" fora do esquema.` });
  }
  return out.sort((a, b) => a.from - b.from);
}

/** Returns the text of the schema count above the config editor. */
function schemaCountText({ warnings, infos }) {
  const parts = [];
  if (warnings) parts.push(warnings === 1 ? '1 aviso de esquema' : `${warnings} avisos de esquema`);
  if (infos) parts.push(infos === 1 ? '1 chave desconhecida' : `${infos} chaves desconhecidas`);
  return parts.join(' · ');
}

const VIEWER_FORM_KEYS = ['name', 'title', 'description', 'slug', 'keywords', 'is_active', 'show_help', 'show_credits',
  'show_contact', 'on_homepage', 'img_icon', 'img_logo', 'img_logo_alt', 'send_email_notifications_admin',
  'email_notifications_admin', 'email_notifications_admin_roles'];

/** Splits the comma list of the viewer notification emails. */
const splitEmails = (value) => (value ? value.split(',').map((e) => e.trim()).filter(Boolean) : []);

/** True when a component of type ContactForm is in the list or in the children of one. */
const hasContactForm = (components) => Array.isArray(components) && components.some((c) =>
  c && typeof c === 'object' && (c.type === 'ContactForm' || hasContactForm(c.children)));

const sortRolesArray = (data) => {
  if (!data) return data;

  return data.sort(function(a, b) {
    if (a.name.toLowerCase() < b.name.toLowerCase()) return -1;
    if (a.name.toLowerCase() > b.name.toLowerCase()) return 1;
    return 0;
  });
}

// Prime ListBox (multiple) replacement: a bordered checkbox list; the checked
// ids are what the Remover button acts on.
const SelectionList = ({ options, value, onChange, ariaLabel }) => (
  <Paper withBorder p="xs" role="group" aria-label={ariaLabel} style={{ maxHeight: '14rem', overflowY: 'auto' }}>
    <Stack gap="xs">
      {options.map((option) => (
        <Checkbox
          key={option.id}
          size="md"
          label={option.name}
          checked={!!value && value.includes(option.id)}
          onChange={(e) =>
            onChange(
              e.currentTarget.checked
                ? [...(value || []), option.id]
                : (value || []).filter((id) => id !== option.id)
            )
          }
        />
      ))}
    </Stack>
  </Paper>
);

const tabItems = [
  { value: 'base', label: 'Dados Base', icon: IconHome },
  { value: 'ui', label: 'UI', icon: IconHome },
  { value: 'config', label: 'Configuração', icon: IconCog },
  { value: 'form', label: 'Formulário', icon: IconFileEdit, badge: 'Beta' },
  { value: 'prints', label: 'Plantas', icon: IconPrint }
];

const HISTORY_TAB = { value: 'history', label: 'Histórico', icon: IconHistory };


function ViewerForm(props) {

  const {
    dispatch
  } = props;

  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [activeTab, setActiveTab] = useState('base');

  const [data, setData] = useState(props.data || {});

  const [configJson, setConfigJson] = useState(data?.config_json ? JSON.stringify(data.config_json, null, 2) : '{}');
  const [manifestJson, setManifestJson] = useState(data?.manifest_json ? JSON.stringify(data.manifest_json, null, 2) : null);
  const [customStyle, setCustomStyle] = useState(data?.custom_style ? data.custom_style : null);

  const [roles, setRoles] = useState(props?.data?.roles ? sortRolesArray([...props.data.roles]) : []);
  const [availableRoles, setAvailableRoles] = useState(null);
  const [selectedRoles, setSelectedRoles] = useState(null);
  const [removedRoles, setRemovedRoles] = useState(null);
  const [roleNames, setRoleNames] = useState([]);

  const [selectedOwner, setSelectedOwner] = useState(data?.owner ? { id: data.owner.id, username: data.owner.username, name: data.owner.name, active: data.owner.active } : null);

  const [printsList, setPrintsList] = useState([]);
  const [groupsList, setGroupsList] = useState([]);
  const [printChilds, setPrintChilds] = useState({ prints: props.data?.prints || [], groups: props.data?.print_groups || [] });

  const customStyleEditor = useRef(null);
  const jsonConfigEditor = useRef(null);
  const [schemaLint, setSchemaLint] = useState({ warnings: 0, infos: 0, first: null });

  const configLint = useCallback((view) => {
    const diagnostics = viewerConfigDiagnostics(view);
    const warnings = diagnostics.filter(d => d.severity === 'warning');
    const infos = diagnostics.length - warnings.length;
    const first = (warnings[0] || diagnostics[0])?.from ?? null;
    setSchemaLint({ warnings: warnings.length, infos, first });
    return diagnostics;
  }, []);

  const { core } = useContext(AppContext);

  const adminOrManager = isAdminOrManager(props.auth);
  const admin = isAdmin(props.auth);
  const sharedLibrary = useSharedLibrary(admin);
  const [pickerOpened, setPickerOpened] = useState(false);

  const parsedConfig = useMemo(() => {
    try {
      const value = JSON.parse(configJson);
      return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    } catch (e) {
      return null;
    }
  }, [configJson]);
  const badCodes = useMemo(() => unknownSharedCodes(sharedCodes(parsedConfig), sharedLibrary), [parsedConfig, sharedLibrary]);
  const showContactFields = !parsedConfig || hasContactForm(parsedConfig.components);

  const API_URL = core.API_URL;

  const { register, control, handleSubmit, watch, formState: { errors }, setValue, getValues } = useForm({
    defaultValues: {...data}
  });

  useEffect(() => {
    const params = {
      pagination: { page: 1, perPage: 1000},
      sort: { field: 'name', order: 'Asc' },
      filter: {}
    }

    const params_roles = { ...params, fields: 'total,items{id,name}' };

    const params_prints = { ...params, fields: 'total,items{id,code,title}' };

    const params_print_groups = {
      pagination: { page: 1, perPage: 1000},
      sort: { field: 'title', order: 'Asc' },
      filter: {},
      fields: 'total,items{id,code,title}'
    }

    setIsLoading(true);

    Promise.all([
      dataProvider(API_URL + '/security').getList('roles', params_roles).catch((error) => error),
      dataProvider(API_URL + '/portal').getList('prints', params_prints).catch((error) => error),
      dataProvider(API_URL + '/portal').getList('prints/groups', params_print_groups).catch((error) => error)
    ]).then((result) => {
      const roles_result = result[0];
      const rids = props?.data?.roles ? props.data.roles.map(v => v.id) : [];
      setAvailableRoles(sortRolesArray(roles_result.data.filter(v => !rids.includes(v.id))
        .map(r => { return { id: r.id, name: r.name} })));
      setRoleNames((roles_result.data || []).map(r => r.name));

      const prints_result = result[1]?.data || [];
      setPrintsList(prints_result);
      const groups_result = result[2]?.data || [];
      setGroupsList(groups_result);

      setIsLoading(false);

    }).catch((error) => {
      setIsLoading(false);
    });

    if (!(props?.data?.id)) {
      findUserByEmail(API_URL, props.auth?.data?.username).then((owner) => {
        if (owner) setSelectedOwner(owner);
      }).catch(() => null);
    }
  }, []);

  const searchOwner = useCallback((query, page, perPage) => searchUsers(API_URL, query, page, perPage), [API_URL]);

  // Close a left-behind search panel when leaving a tab so it isn't sitting
  // open the next time the tab is revealed.
  useEffect(() => {
    if (activeTab !== 'ui') customStyleEditor.current?.closeSearch();
    if (activeTab !== 'config') jsonConfigEditor.current?.closeSearch();
  }, [activeTab]);

  // MultiSelect exchanges string values; ids are numbers everywhere else.
  const addRoles = () => {
    if (!availableRoles || !selectedRoles) return;

    const ids = selectedRoles.map(Number);
    const new_roles = availableRoles.filter(v => ids.includes(v.id));
    const new_available_roles = availableRoles.filter(v => !ids.includes(v.id));

    setRoles(sortRolesArray([...roles, ...new_roles]));
    setAvailableRoles(sortRolesArray([...new_available_roles]));
    setSelectedRoles(null);
    setRemovedRoles(null);
  }

  const removeRoles = () => {
    if (!removedRoles) return;

    const new_available_roles = roles.filter(v => removedRoles.includes(v.id));
    const new_roles = roles.filter(v => !removedRoles.includes(v.id));

    setRoles(sortRolesArray([...new_roles]));
    setAvailableRoles(sortRolesArray([...availableRoles, ...new_available_roles]));
    setRemovedRoles(null);
    setSelectedRoles(null);
  }

  const { goBack, openCreated } = useRecordNavigation('/viewers');

  const buildData = (formData) => {
    let manifest_json = null;
    let config_json = null;

    try {
      manifest_json = manifestJson ?  JSON.parse(manifestJson) : null;
    } catch (e) {
        notify.error('Gravar Registo', 'O App Manifest não é JSON válido');
        return null;
    }

    try {
      config_json = JSON.parse(configJson);
    } catch (e) {
        notify.error('Gravar Registo', 'A Configuração não é JSON válido');
        return null;
    }

    return {
      id: formData.id,
      name: formData.name,
      title: formData.title,
      description: formData.description,
      slug: formData.slug,
      keywords: formData.keywords,
      is_active: formData.is_active,
      show_help: formData.show_help,
      show_credits: formData.show_credits,
      show_contact: formData.show_contact,
      on_homepage: formData.on_homepage,
      send_email_notifications_admin: formData.send_email_notifications_admin !== false,
      email_notifications_admin: splitEmails(formData.email_notifications_admin).join(',') || null,
      email_notifications_admin_roles: formData.email_notifications_admin_roles?.length ? formData.email_notifications_admin_roles : null,
      img_icon: formData.img_icon ? formData.img_icon : null,
      img_logo: formData.img_logo ? formData.img_logo : null,
      img_logo_alt: formData.img_logo_alt ? formData.img_logo_alt : null,
      manifest_json: manifest_json,
      custom_style: customStyle ? customStyle : null,
      config_json: config_json,
      owner_id: selectedOwner ? selectedOwner.id : null,
      roles: roles ? roles.map(r => r.id) : [],
      prints: printChilds?.prints ? printChilds.prints : [],
      print_groups: printChilds?.groups ? printChilds.groups : []
    }
  };

  const summary = useChangeSummary({
    record: data,
    initialPayload: () => buildData(data),
    save: (payload) => dataProvider(API_URL + '/portal').update('viewers', { id: data.id, data: payload }),
    onReload: props.onReload
  });

  const history = useRecordHistory({
    url: data.id ? `${API_URL}/portal/viewers/${data.id}/history` : null,
    savedCount: summary.savedCount,
    current: () => buildData(getValues()),
    fromSnapshot: (s) => ({
      id: s.id,
      name: s.name,
      title: s.title,
      description: s.description,
      slug: s.slug,
      keywords: s.keywords,
      is_active: s.is_active,
      show_help: s.show_help,
      show_credits: s.show_credits,
      show_contact: s.show_contact,
      on_homepage: s.on_homepage,
      send_email_notifications_admin: s.send_email_notifications_admin !== false,
      email_notifications_admin: s.email_notifications_admin || null,
      email_notifications_admin_roles: s.email_notifications_admin_roles?.length ? s.email_notifications_admin_roles : null,
      img_icon: s.img_icon || null,
      img_logo: s.img_logo || null,
      img_logo_alt: s.img_logo_alt || null,
      manifest_json: s.manifest_json ?? null,
      custom_style: s.custom_style || null,
      config_json: s.config_json ?? {},
      owner_id: s.owner_id ?? null,
      roles: s.roles || [],
      prints: (s.prints || []).map((id) => printsList.find((p) => p.id === id) || { id }),
      print_groups: (s.print_groups || []).map((id) => groupsList.find((g) => g.id === id) || { id })
    }),
    onRestore: (p) => {
      VIEWER_FORM_KEYS.forEach((k) => setValue(k, p[k] ?? null, { shouldDirty: true }));
      setConfigJson(JSON.stringify(p.config_json || {}, null, 2));
      setManifestJson(p.manifest_json ? JSON.stringify(p.manifest_json, null, 2) : null);
      setCustomStyle(p.custom_style || null);
      const allRoles = [...roles, ...(availableRoles || [])];
      setRoles(sortRolesArray(allRoles.filter((r) => p.roles.includes(r.id))));
      setAvailableRoles(sortRolesArray(allRoles.filter((r) => !p.roles.includes(r.id))));
      setSelectedOwner(p.owner_id ? { id: p.owner_id } : null);
      if (p.owner_id) {
        findUserById(API_URL, p.owner_id).then((owner) => {
          if (owner) setSelectedOwner((cur) => (cur?.id === owner.id ? owner : cur));
        }).catch(() => null);
      }
      setPrintChilds({ prints: p.prints, groups: p.print_groups });
    }
  });

  const onSubmit = (formData) => {
    const new_data = buildData(formData);
    if (!new_data) return false;

    if (data.id) {
      summary.submit(new_data);
    } else {
      setIsSaving(true);
      const provider = dataProvider(API_URL + '/portal');
      const params = {
        data: {...new_data}
      }
      provider.create('viewers', params).then(d => {
        openCreated(d.data.id);
        notify.success('Criar Registo', 'Registo criado com sucesso');
      }).catch(e => {
        notify.error('Criar Registo', 'Ocorreu um erro ao criar o registo');
      }).finally(() => {
        setIsSaving(false);
      });
    }
  };

  const fieldError = (errors, name) => {
    if (errors && errors[name]) {
      if (errors[name].message) return errors[name].message;

      if (errors[name].type === 'required') {
        return 'Campo obrigatório';
      } else if (errors[name].type === 'maxLength') {
        return 'O número de caracteres é superior à dimensão máxima permitida';
      } else if (errors[name].type === 'pattern') {
        return 'Formato inválido';
      }
    }
    return undefined;
  };

  const ownerIcon = selectedOwner?.id > 0
    ? (selectedOwner.active ? 'fas fa-user-alt' : 'fas fa-user-alt-slash')
    : 'far fa-user';

  return (
    <Box pos="relative">
      <LoadingOverlay visible={isLoading} />

      <Tabs value={activeTab} onChange={(value) => value && setActiveTab(value)}>
        <Tabs.List>
          {(data.id ? [...tabItems, HISTORY_TAB] : tabItems).map((item) => (
            <Tabs.Tab key={item.value} value={item.value} leftSection={<item.icon fixedWidth />}
              rightSection={item.badge ? <Badge size="xs" variant="light">{item.badge}</Badge> : null}>
              {item.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs>

      <form onSubmit={handleSubmit(onSubmit)} style={{ position: 'relative' }}>

        {history.notice}

        <PageSection style={activeTab === 'base' ? undefined : HIDDEN}>

            <Grid gap="sm">

              <Grid.Col span={{ base: 12, md: 2 }}>
                <TextInput id="id" label="Id" value={data.id || ''} readOnly />
              </Grid.Col>

              <Grid.Col ta="center" span={{ base: 12, md: 4 }}>
                <Box component="label" display="block">&nbsp;</Box>
                <Controller
                  control={control}
                  name="is_active"
                  render={({ field }) => (
                    <Switch
                      size="md"
                      style={{ display: 'inline-block' }}
                      label={field.value ? 'Mapa Ativo' : 'Mapa Não Ativo'}
                      checked={!!field.value}
                      onChange={(e) => field.onChange(e.currentTarget.checked)}
                    />
                  )}
                />
              </Grid.Col>

              { adminOrManager &&
              <Grid.Col span={{ base: 12, md: 4 }}>
                <Group gap="xs" align="flex-end" wrap="nowrap">
                  <TextInput
                    label="Dono"
                    readOnly
                    leftSection={<i className={ownerIcon} />}
                    value={ selectedOwner?.id > 0 ? `${selectedOwner.name} (${selectedOwner.username})` : 'Anónimo' }
                    style={{ flex: 1 }}
                  />

                  <UserPicker search={searchOwner} onSelect={setSelectedOwner} texts={USER_PICKER_TEXTS}>
                    <ActionIcon type="button" size="input-md" aria-label="Alterar dono" title="Alterar">
                      <i className="fas fa-user-edit" />
                    </ActionIcon>
                  </UserPicker>

                  { (selectedOwner?.id > 0) &&
                    <ActionIcon type="button" size="input-md" color="danger" aria-label="Remover dono"
                      onClick={() => { setSelectedOwner(null); }}>
                      <IconX />
                    </ActionIcon>
                  }
                </Group>
              </Grid.Col>
              }

              <Grid.Col span={{ base: 12, md: 6 }}>
                <TextInput id="name" label="Designação"
                  error={fieldError(errors, 'name')}
                  {...register('name', { required: 'Campo obrigatório.' })} />
              </Grid.Col>

              <Grid.Col span={{ base: 12, md: 6 }}>
                <TextInput id="title" label="Título"
                  error={fieldError(errors, 'title')}
                  {...register('title', { required: 'Campo obrigatório.' })} />
              </Grid.Col>

              <Grid.Col span={{ base: 12, md: 6 }}>
                <TextInput id="slug" label="Slug" {...register('slug')} />
              </Grid.Col>

              <Grid.Col span={{ base: 12, md: 6 }}>
                <Controller name="keywords" control={control} render={({ field }) => (
                  <TagsInput id="keywords" label="Tags" value={field.value || []} onChange={field.onChange} />
                )} />
              </Grid.Col>

              {showContactFields && <Grid.Col span={{ base: 12, md: 6 }}>
                <Controller name="email_notifications_admin" control={control} render={({ field }) => (
                  <TagsInput id="email_notifications_admin" label="Emails das mensagens de contacto"
                    description="Recebem as mensagens do formulário de contacto. Vazio: a lista da configuração do servidor."
                    value={splitEmails(field.value)} onChange={(v) => field.onChange(v.join(','))} />
                )} />
                <Controller name="email_notifications_admin_roles" control={control} render={({ field }) => (
                  <MultiSelect id="email_notifications_admin_roles" mt="xs"
                    label="Perfis que recebem as mensagens de contacto"
                    description="Os utilizadores ativos destes perfis recebem as mensagens, além dos emails acima."
                    data={[...new Set([...roleNames, ...(field.value || [])])].sort((a, b) => a.localeCompare(b))}
                    value={field.value || []}
                    onChange={(v) => field.onChange(v.length ? v : null)}
                    placeholder="Selecionar" searchable clearable />
                )} />
                <Controller name="send_email_notifications_admin" control={control} render={({ field }) => (
                  <Switch size="md" mt="xs" label="Enviar email das mensagens de contacto"
                    checked={field.value !== false}
                    onChange={(e) => field.onChange(e.currentTarget.checked)} />
                )} />
              </Grid.Col>}

              <Grid.Col span={{ base: 12, md: 6 }}>
                <Input.Label>Perfis</Input.Label>
                <Paper p="xs">
                  { (availableRoles && availableRoles.length > 0) &&
                  <>
                  <Box p="xs" pl={0} mb="sm">
                    <MultiSelect
                      data={availableRoles.map(r => ({ value: String(r.id), label: r.name }))}
                      value={selectedRoles || []}
                      onChange={(value) => setSelectedRoles(value.length ? value : null)}
                      placeholder="Selecionar"
                      searchable clearable />
                  </Box>
                  <Grid gap="sm">
                    <Grid.Col span="auto"></Grid.Col>
                    <Grid.Col span="auto">
                        <Button type="button"
                          disabled={(!selectedRoles || selectedRoles.length === 0)}
                        onClick={addRoles}>Adicionar</Button>
                    </Grid.Col>
                    <Grid.Col span="auto"></Grid.Col>
                  </Grid>
                  </>
                  }
                  { (roles && roles.length > 0) ?
                    <>
                    <Box pl={0} pt="xs" p="xs" mb="sm">
                      <SelectionList options={roles} value={removedRoles}
                        onChange={setRemovedRoles} ariaLabel="Perfis atribuídos" />
                    </Box>
                    <Grid gap="sm">
                      <Grid.Col span="auto"></Grid.Col>
                      <Grid.Col span="auto">
                        <Button type="button"
                        disabled={(!removedRoles || removedRoles.length === 0)}
                        onClick={removeRoles}>Remover</Button>
                      </Grid.Col>
                      <Grid.Col span="auto"></Grid.Col>
                    </Grid>
                    </> :
                    <Grid justify="center" gap="sm">
                      <Grid.Col mt="md" mb="xs" span={12}>
                        <Alert color="warning" py="xs">
                          <Group justify="center" gap="xs" wrap="nowrap">
                            <IconAlertTriangle />
                            <span>Adicione um ou mais Perfis</span>
                          </Group>
                        </Alert>
                      </Grid.Col>
                    </Grid>
                  }
                </Paper>
              </Grid.Col>

            </Grid>

          </PageSection>

        <PageSection style={activeTab === 'ui' ? undefined : HIDDEN}>
            <Grid gap="sm">

              <Grid.Col span={{ base: 12, md: 4 }}>
                <TextInput id="img_icon" label="Icon" {...register('img_icon')} />
              </Grid.Col>

              <Grid.Col span={{ base: 12, md: 4 }}>
                <TextInput id="img_logo" label="Logo" {...register('img_logo')} />
              </Grid.Col>

              <Grid.Col span={{ base: 12, md: 4 }}>
                <TextInput id="img_logo_alt" label="Logo Alternativo" {...register('img_logo_alt')} />
              </Grid.Col>

              <Grid.Col span={12}>
                <Input.Label>App Manifest</Input.Label>
                  <CodeEditor
                    language="json"
                    value={manifestJson}
                    onChange={setManifestJson}
                    minHeight="120px"
                    maxHeight="360px"
                    aria-label="App Manifest"
                  />
              </Grid.Col>

              <Grid.Col span={12}>
                <Group justify="flex-end" gap="xs" wrap="nowrap" mb={4}>
                  <ActionIcon type="button" size="input-md" aria-label="Undo" title="Undo"
                    onClick={e => {
                      e.preventDefault();
                      customStyleEditor.current?.undo();
                    }}>
                    <IconUndo />
                  </ActionIcon>
                  <ActionIcon type="button" size="input-md" aria-label="Redo" title="Redo"
                    onClick={e => {
                      e.preventDefault();
                      customStyleEditor.current?.redo();
                    }}>
                    <IconRefresh />
                  </ActionIcon>
                  <ActionIcon type="button" size="input-md" color="warning" aria-label="Pesquisar texto" title="Pesquisar texto"
                    onClick={e => {
                      e.preventDefault();
                      customStyleEditor.current?.openSearch();
                    }}>
                    <IconSearch />
                  </ActionIcon>
                </Group>
                <Input.Label>Style (Código)</Input.Label>
                <CodeEditor
                  ref={customStyleEditor}
                  language="css"
                  value={customStyle}
                  onChange={setCustomStyle}
                  minHeight="120px"
                  maxHeight="360px"
                  aria-label="Style (Código)"
                />
              </Grid.Col>

            </Grid>
          </PageSection>

        <PageSection style={activeTab === 'config' ? undefined : HIDDEN}>
            {badCodes.length > 0 &&
              <Alert color="warning" py="xs" mb="xs" icon={<IconAlertTriangle />} data-testid="shared-unknown-codes">
                {badCodes.length === 1 ? 'Este código de camada partilhada não existe na biblioteca: ' : 'Estes códigos de camada partilhada não existem na biblioteca: '}
                <b>{badCodes.join(', ')}</b>. O visualizador não mostra estas camadas.
              </Alert>
            }
            <Group justify="space-between" gap="xs" wrap="nowrap" mb={4}>
              <Group gap="xs" wrap="nowrap">
                {admin &&
                  <Button type="button" size="xs" variant="light" leftSection={<IconPlus />} disabled={!parsedConfig || !sharedLibrary}
                    onClick={() => setPickerOpened(true)} data-testid="shared-picker-open">Adicionar camada partilhada</Button>
                }
                {(schemaLint.warnings > 0 || schemaLint.infos > 0) && <>
                  <Text size="sm" c={schemaLint.warnings ? 'warning' : 'dimmed'} data-testid="schema-lint-count">
                    {schemaCountText(schemaLint)}
                  </Text>
                  <Anchor component="button" type="button" size="sm" data-testid="schema-lint-first"
                    onClick={() => {
                      if (schemaLint.first !== null) jsonConfigEditor.current?.goTo(schemaLint.first);
                    }}>
                    Ir para o primeiro
                  </Anchor>
                </>}
              </Group>
              <Group gap="xs" wrap="nowrap">
                <ActionIcon type="button" size="input-md" aria-label="Undo" title="Undo"
                  onClick={e => {
                    e.preventDefault();
                    jsonConfigEditor.current?.undo();
                  }}>
                  <IconUndo />
                </ActionIcon>
                <ActionIcon type="button" size="input-md" aria-label="Redo" title="Redo"
                  onClick={e => {
                    e.preventDefault();
                    jsonConfigEditor.current?.redo();
                  }}>
                  <IconRefresh />
                </ActionIcon>
                <ActionIcon type="button" size="input-md" color="warning" aria-label="Pesquisar texto" title="Pesquisar texto"
                  onClick={e => {
                    e.preventDefault();
                    jsonConfigEditor.current?.openSearch();
                  }}>
                  <IconSearch />
                </ActionIcon>
              </Group>
            </Group>
            <CodeEditor
              ref={jsonConfigEditor}
              language="json"
              value={configJson}
              onChange={setConfigJson}
              lint={configLint}
              height="calc(100vh - 300px)"
              aria-label="Config JSON"
            />
          </PageSection>

        <PageSection style={activeTab === 'form' ? undefined : HIDDEN}>
            <ViewerFormView
              configText={configJson}
              onConfigTextChange={setConfigJson}
              viewerId={data.id}
              active={activeTab === 'form'}
              sharedLibrary={admin ? sharedLibrary : undefined}
              savedConfig={data.config_json}
            />
          </PageSection>

        <PageSection style={activeTab === 'prints' ? undefined : HIDDEN}>

            <PrintGroupChildsEditor
              data={printChilds}
              printsList={printsList}
              groupsList={groupsList}
              onChange={(data) => {
                setPrintChilds(data);
              }}
            />

          </PageSection>

        {activeTab === 'history' && <PageSection>{history.table}</PageSection>}

        <Group justify="flex-end" mt="md" mb="md">
          <Button
            type="button"
            variant="default"
            leftSection={<IconArrowLeft />}
            disabled={isSaving}
            onClick={goBack}>Voltar</Button>
          <Button
            type="submit"
            leftSection={<IconSave />}
            loading={isSaving || summary.saving}>Gravar</Button>
        </Group>

        {summary.dialog}
        {history.dialog}

        {admin &&
          <SharedLayerPicker
            opened={pickerOpened}
            onClose={() => setPickerOpened(false)}
            config={parsedConfig || {}}
            library={sharedLibrary}
            onAdd={(next) => setConfigJson(JSON.stringify(next, null, 2))}
          />
        }

      </form>

    </Box>

  );

}

export default connect(state => ({ auth: state.auth }))(ViewerForm);
