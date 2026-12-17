import React, { useEffect, useRef, useState } from 'react';
import { FigTreeEvaluator } from 'fig-tree-evaluator';
import { Alert, Button, Group } from '@mantine/core';
import { notify, IconChevronLeft, IconInfoCircle } from '@scalargis/ui';

import {
  i18n,
  JsonForm,
  JsonFormContext,
  JsonFormDefaultRenderers,
  JsonFormValidationMode
} from '../../components';

import { getFeatures, getSearchConditions } from './service';
import { conditionsToCql, setMapFilter } from './mapFilter';
import SearchLayerResults from './SearchLayerResults';


const fig = new FigTreeEvaluator({ evaluateFullObject: true });


export default function SearchLayerForm(props) {
  const {core, viewer, auth, actions, pubsub, dispatch, mainMap, Models, layers, layer,
    searchConfig, schemaConfig, goPanelSearchPrev} = props;

  const {schema={}, uischema={}, geometry_field} = schemaConfig || {};

  const id = searchConfig?.id;

  const searchTitle = searchConfig?.title ? i18n.translateValue(searchConfig.title, searchConfig?.title) : "";

  const [formData, setFormData] = useState({});
  const [formErrors, setFormErrors] = useState({});
  const [results, setResults] = useState({});

  const lastSearch = useRef(0);
  const pending = useRef(false);

  const filterMap = (cql) => setMapFilter(mainMap, searchConfig, lastSearch, cql);

  useEffect(() => () => {
    lastSearch.current += 1;
    if (pending.current) props.setBlockedPanel(false);
    setMapFilter(mainMap, searchConfig, lastSearch, null);
  }, [mainMap, searchConfig]);

  const validationMode = JsonFormValidationMode[searchConfig?.validationMode];

  const doSearch = (startIndex=0, maxFeatures, filter, sort) => {
    let start = null;
    let numRecords = null;

    if (searchConfig.pagination == null || searchConfig.pagination === true) {
      start = startIndex;
      numRecords = maxFeatures || searchConfig.maxFeatures || 10;
    }

    const cfg = {geometry_field, ...searchConfig};

    const search = ++lastSearch.current;
    pending.current = true;
    props.setBlockedPanel(true);

    return getFeatures({core, cfg, schema, startIndex: start, maxFeatures: numRecords, filter, sort, viewer, auth}).then(data=> {
      if (search !== lastSearch.current) return;
      const new_results = {...results};
      new_results[id] ={
        filter: filter || {},
        sort: sort || {},
        startIndex,
        maxFeatures: numRecords,
        total: data.total,
        features: data.features
      };
      if (layer && layer.current) layer.current.getSource().clear();
      setResults(new_results);
      filterMap(conditionsToCql(getSearchConditions(filter, schema)));
    }).catch(error => {
      if (search !== lastSearch.current) return;
      console.log(error);
      notify.error('Ocorreu um erro', 'Não foi possível realizar a pesquisa');
    }).finally(()=> {
      if (search !== lastSearch.current) return;
      pending.current = false;
      props.setBlockedPanel(false);
    });
  }

  return (
    <>
      {goPanelSearchPrev && <div className="mt-2">
        <Button
          size="xs"
          leftSection={<IconChevronLeft />}
          onClick={e => { goPanelSearchPrev(); }}>
          {i18n.translateValue("back", "Voltar")}
        </Button>
      </div>}

      <div className="mt-2">{searchTitle}</div>
      <hr />

      <React.Fragment>
        <div className="mt-3">
          <JsonFormContext.Provider value={{utils: Models.Utils}}>
            <JsonForm
              schema={schema}
              uischema={uischema}
              data={id ? formData[id] || {} : {} }
              renderers={JsonFormDefaultRenderers}
              onChange={({ data, errors }) => {
                const _formdata = {...formData};
                _formdata[id] = data;
                setFormData(_formdata);

                const _formerrors = {...formErrors}
                _formerrors[id] = errors;
                setFormErrors(_formerrors);
              }}
              validationMode={validationMode}
            />
          </JsonFormContext.Provider>
        </div>

        <Group justify="center" mt="md">
          <Button onClick={() => {
              const _formdata = {...formData};
              _formdata[id] = {};
              setFormData(_formdata);

              const _formerrors = {...formErrors};
              _formerrors[id] = {};
              setFormErrors(_formerrors);

              const _results = {...results};
              _results[id] = null;
              setResults(_results);

              if (layer && layer.current) layer.current.getSource().clear();

              lastSearch.current += 1;
              if (pending.current) props.setBlockedPanel(false);
              pending.current = false;
              filterMap(null);
            }}>
            {i18n.translateValue("clear", "Limpar")}
          </Button>
          <Button onClick={async (e) => {
              if (formErrors[id]?.length) return;

              const getFormData = async (schema, formData, config) => {
                let _formData = {...formData};
                if (config?.transformer) {
                  const result = await fig.evaluate(config?.transformer, {data: _formData});
                  _formData = result;
                }

                if (config?.fields_exclude_query?.length) {
                  const tmpFields = {};
                  Object.keys(_formData).forEach(k => {
                    if (!config.fields_exclude_query.includes(k)) {
                      tmpFields[k] = _formData[k];
                    }
                  });
                  _formData = {...tmpFields}
                }

                const template = config?.fields_form;

                if (!_formData || !template) return _formData;

                //Get filled form fields
                const formvalues = {};
                Object.entries(_formData).forEach(([k, v]) => {
                  const val = (typeof v == 'number' && Number.isNaN(v)) ? null : v + '';
                  if (val !== null && val !== '') {
                    formvalues[k] = v;
                  }
                });

                //Apply expression to filled form fields values
                const fielddata = Object.entries(formvalues).map(([k, v]) => {
                  let final_value = v;
                  if (k in template && template[k].expression) {
                    final_value = template[k].expression.replace('{value}', v);
                    Object.entries(formvalues).forEach(([f, z]) => {
                      final_value = final_value.replace('{' + f + '}', z);
                    });
                  }
                  return {[k]: final_value};
                }).reduce((obj, val) => {
                  return Object.assign(obj, val);
                }, {});

                //Apply expression to virtual form fields
                const virtualdata = Object.entries(template).filter(([k, v]) => {
                  //Exclude form fields
                  return !(k in (_formData || {})) && !(k in (schema?.properties || {}));
                }).map(([k, v]) => {
                  let final_value = v.expression;
                  Object.entries(formvalues).forEach(([f, z]) => {
                    final_value = final_value.replace('{' + f + '}', z);
                  });
                  return { [k]: final_value};
                }).reduce((obj, val) => {
                  return Object.assign(obj, val);
                }, {});

                const data = {...virtualdata, ...fielddata};
                return data;
              }

              //Combine values of form and virtual fields
              const data = await getFormData(schema, formData[id], searchConfig);

              //Set default sort field
              let sort;
              if (searchConfig?.fields_sort?.length) {
                sort = {}
                sort[searchConfig.fields_sort[0]] = 'ASC';
              }

              doSearch(0, null, data, sort);

          }}>
            {i18n.translateValue("search", "Pesquisar")}
          </Button>
        </Group>

        {(results && results[id] && results[id].total === 0) &&
          <Alert color="informative" py="xs" mt="lg">
            <Group justify="center" gap="xs" wrap="nowrap">
              <IconInfoCircle />
              <span>{i18n.translateValue("noResultsFound", "Pesquisa sem resultados")}</span>
            </Group>
          </Alert>
        }

        {(results && results[id] && results[id].total > 0) &&
          <SearchLayerResults
            core={core}
            viewer={viewer}
            auth={auth}
            actions={actions}
            Models={Models}
            pubsub={pubsub}
            dispatch={dispatch}
            mainMap={mainMap}
            layers={layers}
            layer={layer}
            searchConfig={searchConfig}
            results={results[id]}
            doSearch={doSearch}
          />
        }
      </React.Fragment>
    </>
  )

}
