import { useEffect, useState } from 'react';
import { fetchUnitCatalog } from './unitsApi';

/* Unit groups for the combobox - read from GET /api/localization/units/. */
export default function useUnitCatalog() {
  const [state, setState] = useState({ loading: true, groups: [], error: '' });

  useEffect(() => {
    let alive = true;
    fetchUnitCatalog()
      .then((data) => {
        if (!alive) return;
        setState({ loading: false, groups: data?.groups || [], error: '' });
      })
      .catch((err) => {
        if (!alive) return;
        setState({
          loading: false,
          groups: [],
          error: err?.message || 'Não foi possível carregar as unidades.',
        });
      });
    return () => {
      alive = false;
    };
  }, []);

  return state;
}