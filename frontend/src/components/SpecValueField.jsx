import { useEffect, useState } from 'react';
import { fetchUnitCatalog } from './unitsApi';

/* Grupos de unidades do combobox (vêm de /api/localization/units/). */
export default function useUnitCatalog() {
  const [state, setState] = useState({ loading: true, groups: [], regions: [], error: '' });

  useEffect(() => {
    let alive = true;
    fetchUnitCatalog()
      .then((data) => {
        if (!alive) return;
        setState({
          loading: false,
          groups: data?.groups || [],
          regions: data?.regions || [],
          error: '',
        });
      })
      .catch((err) => {
        if (!alive) return;
        setState({
          loading: false,
          groups: [],
          regions: [],
          error: err?.message || 'Não foi possível carregar as unidades.',
        });
      });
    return () => {
      alive = false;
    };
  }, []);

  return state;
}