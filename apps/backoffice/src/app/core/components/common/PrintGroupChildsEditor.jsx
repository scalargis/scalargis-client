import React, { useState, useEffect, Component } from "react";
import { ActionIcon, Alert, Box, Button, Grid, Group, MultiSelect, Paper } from '@mantine/core';
import { CollapsiblePanel, ConfirmPopover, IconInfoCircle, IconX } from '@scalargis/ui';
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import { getItemStyle, getFieldListStyle } from "./utils";
import { searchPrintRecords } from "./printRecords";


const SEARCH_PAUSE = 300;
const NOT_SEARCHED = { text: '', records: [], truncated: false, failed: false };

const SEARCH_TEXTS = {
  placeholder: 'Pesquisar código ou título',
  hint: 'Escreva para pesquisar',
  searching: 'A pesquisar...',
  failed: 'Não foi possível pesquisar. Altere o texto para tentar de novo.',
  truncated: 'Só aparecem os primeiros resultados. Escreva mais letras para restringir a lista.',
  allAdded: 'Os registos encontrados já foram adicionados',
  none: 'Não foram encontrados registos'
};

const toOption = (record) => ({ value: String(record.id), label: record.title || record.code || '', code: record.code });

/** Returns the text that the picker shows when it lists no option. */
const emptyText = (query, found, matches) => {
  if (!query) return SEARCH_TEXTS.hint;
  if (found.text !== query) return SEARCH_TEXTS.searching;
  if (found.failed) return SEARCH_TEXTS.failed;
  if (found.truncated) return SEARCH_TEXTS.truncated;
  return matches.length ? SEARCH_TEXTS.allAdded : SEARCH_TEXTS.none;
};

/** Picker that searches the prints or the print groups on the server while the user types. */
function RecordSelector({ apiUrl, resource, data, excludeId, onChange }) {

  const [search, setSearch] = useState('');
  const [found, setFound] = useState(NOT_SEARCHED);
  const [picked, setPicked] = useState([]);

  const query = search.trim();

  useEffect(() => {
    if (!query) {
      setFound(NOT_SEARCHED);
      return undefined;
    }
    let live = true;
    const timer = setTimeout(() => {
      searchPrintRecords(apiUrl, resource, query)
        .then((result) => { if (live) setFound({ ...NOT_SEARCHED, ...result, text: query }); })
        .catch(() => { if (live) setFound({ ...NOT_SEARCHED, text: query, failed: true }); });
    }, SEARCH_PAUSE);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [apiUrl, resource, query]);

  const added = new Set((data || []).map((record) => record.id));
  const matches = found.text === query ? found.records.filter((record) => record.id !== excludeId) : [];
  const available = matches.filter((record) => !added.has(record.id));
  const known = new Map([...picked, ...available].map((record) => [String(record.id), record]));
  const options = available.map(toOption);
  const dropdown = found.truncated && options.length ? [{ group: SEARCH_TEXTS.truncated, items: options }] : options;

  const addRecords = () => {
    onChange([...picked.filter((record) => !added.has(record.id)), ...(data || [])]);
    setPicked([]);
  }

  return (
    <Paper p="xs">
        <Box p="xs" pl={0} mb="sm">
          <MultiSelect
            data={[...known.values()].map(toOption)}
            value={picked.map((record) => String(record.id))}
            onChange={(values) => setPicked(values.map((value) => known.get(value)))}
            searchValue={search}
            onSearchChange={setSearch}
            clearSearchOnChange={false}
            placeholder={SEARCH_TEXTS.placeholder}
            renderOption={({ option }) => <div>{`[${option.code}] ${option.label}`}</div>}
            filter={() => dropdown}
            loading={!!query && found.text !== query}
            nothingFoundMessage={emptyText(query, found, matches)}
            searchable clearable />
        </Box>
        <Grid gap="sm">
          <Grid.Col span="auto"></Grid.Col>
          <Grid.Col span="auto">
              <Button type="button"
                disabled={picked.length === 0}
              onClick={addRecords}>Adicionar</Button>
          </Grid.Col>
          <Grid.Col span="auto"></Grid.Col>
        </Grid>
      </Paper>
  );
}


const ListChilds = props => {

  const { type } = props;
  const list = props.data;

  if (!list || list.length === 0) {
    return (
      <div>
        <Alert color="informative" py="xs">
          <Group justify="center" gap="xs" wrap="nowrap">
            <IconInfoCircle />
            <span>Selecione uma ou mais opções e clique em 'Adicionar'</span>
          </Group>
        </Alert>
      </div>
    )
  } else {
    return (
      <DragDropContext
        onDragEnd={(result) => {
          // dropped outside the list
          if (!result.destination) return;

          const new_list = [...list];
          const element = new_list[result.source.index];
          new_list.splice(result.source.index, 1);
          new_list.splice(result.destination.index, 0, element);

          props.onChange(new_list);
        }}
      >
        <Droppable droppableId="droppable" type={type}>
          {(provided, snapshot) => (
            <div
              ref={provided.innerRef}
              style={getFieldListStyle(snapshot.isDraggingOver)}
            >

              {list.map((item, index) => (
                <Draggable
                  key={item.id.toString()}
                  draggableId={item.id.toString()}
                  index={index}
                  style={{ "border": "solid 1px lightgray", marginTop: 3 }}
                >
                  {(provided, snapshot) => (
                    <Box
                      ref={provided.innerRef}
                      {...provided.draggableProps}
                      style={{ boxShadow: 'var(--mantine-shadow-xs)', ...getItemStyle(
                        snapshot.isDragging,
                        provided.draggableProps.style
                      ) }}
                    >
                    <div style={{marginBottom: 5 }}>
                      <div style={{ float: "left", paddingTop: 6 }}>
                        <span style={{paddingLeft: "15px"}}>{item.code}</span>
                        <span {...provided.dragHandleProps}>
                          <i className="fas fa-arrows-alt" style={{ float: "left", "paddingTop": 3 }}></i>
                        </span>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <ConfirmPopover
                          message="Tem a certeza que pretende remover?"
                          severity="danger"
                          acceptLabel="Sim"
                          rejectLabel="Não"
                          onConfirm={() => {
                            const new_prints = list.filter(p => p.id !== item.id);
                            props.onChange(new_prints);
                          }}
                        >
                          <ActionIcon type="button" variant="subtle" color="danger" aria-label="Remover" title="Remover">
                            <IconX />
                          </ActionIcon>
                        </ConfirmPopover>
                        </div>
                      </div>

                      <Box pt="xs">
                        <Grid mb={0} gap="sm">
                          <Grid.Col span={12}>
                            <Grid gap="sm">
                              <Grid.Col span={{ base: 12, md: 2 }}><label><strong>Título: </strong></label></Grid.Col>
                              <Grid.Col span={{ base: 12, md: 10 }}>
                                  <span>{item.title}</span>
                              </Grid.Col>
                            </Grid>
                          </Grid.Col>
                        </Grid>
                      </Box>

                    </Box>
                  )}
                </Draggable>
              ))}
              {provided.placeholder}
            </div>
          )}
        </Droppable>
      </DragDropContext>
    );
  }

};

class PrintGroupChildsEditor extends Component {
  constructor(props) {
    super(props);

    this.state = {
      data: props.data || {},
      showGroupForm: false,
      showFieldForm: false,
    };

    this.onChange = props.onChange.bind(this);
    this.onPrintsChange = this.onPrintsChange.bind(this);
    this.onGroupsChange = this.onGroupsChange.bind(this);
  }

  static getDerivedStateFromProps(props, state) {
    if (props.data !== state.data) {
      return { data: props.data };
    }
    return null;
  }

  onGroupsChange(groups) {
    this.onChange({...this.state.data, groups: [...groups]});
  }

  onPrintsChange(prints) {
    this.onChange({...this.state.data, prints: [...prints]});
  }


  render() {
    return (

      <Grid gap="sm">

        <Grid.Col span={{ base: 12, md: 6 }}>
          <CollapsiblePanel header="Plantas" toggleable={false}>
            <Box p="xs">
              <Grid mb="md" gap="sm">
                <Grid.Col span={12}>
                  <RecordSelector
                    apiUrl={this.props.apiUrl}
                    resource="prints"
                    data={this.state.data.prints}
                    onChange={(data) => {
                      this.onPrintsChange(data);
                    }}
                  />
                </Grid.Col>
              </Grid>
              <Grid gap="sm">
                <Grid.Col span={12}>
                  <Paper p="xs">
                    <ListChilds
                      data={this.state.data.prints}
                      type="PRINTS"
                      onChange={(data) => {
                        this.onPrintsChange(data);
                      }}
                    />
                  </Paper>
                </Grid.Col>
              </Grid>
            </Box>
          </CollapsiblePanel>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 6 }}>
          <CollapsiblePanel header="Grupos" toggleable={false}>
            <Box p="xs">
              <Grid mb="md" gap="sm">
                <Grid.Col span={12}>
                  <RecordSelector
                    apiUrl={this.props.apiUrl}
                    resource="prints/groups"
                    excludeId={this.props.excludeGroupId}
                    data={this.state.data.groups}
                    onChange={(data) => {
                      this.onGroupsChange(data);
                    }}
                  />
                </Grid.Col>
              </Grid>
              <Grid gap="sm">
                <Grid.Col span={12}>
                  <Paper p="xs">
                    <ListChilds
                      data={this.state.data.groups}
                      type="GROUPS"
                      onChange={(data) => {
                        this.onGroupsChange(data);
                      }}
                    />
                  </Paper>
                </Grid.Col>
              </Grid>
            </Box>
          </CollapsiblePanel>
        </Grid.Col>

      </Grid>

    );
  }
}

export default PrintGroupChildsEditor;
