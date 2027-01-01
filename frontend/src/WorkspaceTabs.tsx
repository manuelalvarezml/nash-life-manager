import type { ReactNode } from 'react';
import { Historial } from './components/tabs/Historial';
import { PerfilConocimiento } from './components/tabs/PerfilConocimiento';
import { SobreMi } from './components/tabs/SobreMi';
import { Metas } from './components/tabs/Metas';
import { Cuerpo } from './components/tabs/Cuerpo';
import { Nutricion } from './components/tabs/Nutricion';
import { Dinero } from './components/tabs/Dinero';
import { Agenda } from './components/tabs/Agenda';
import { Recuerdos } from './components/tabs/Recuerdos';
import { Actividad } from './components/tabs/Actividad';
import { Intenciones } from './components/tabs/Intenciones';
import { Tendencias } from './components/tabs/Tendencias';

export { Invitations } from './components/Invitations';
export { Dev } from './components/tabs/Dev';

type Props = { page: string; section: number; setSection: (value: number) => void };

export function WorkspaceTabs({ page, section, setSection }: Props) {
  let items: [string, ReactNode][];
  switch (page) {
    case 'Historial': return <Historial />;
    case 'Metas': return <Metas />;
    case 'Dinero': return <Dinero />;
    case 'Memoria':
      items = [
        ['Recuerdos', <Recuerdos />],
        ['Lo que sabe', <PerfilConocimiento />],
        ['Sobre mí', <SobreMi />],
        ['Tendencias', <Tendencias />],
      ];
      break;
    case 'Día':
      items = [['Pendientes', <Intenciones />], ['Actividad', <Actividad />], ['Agenda', <Agenda />]];
      break;
    case 'Salud':
      items = [['Cuerpo', <Cuerpo />], ['Nutrición', <Nutricion />]];
      break;
    default: return null;
  }

  return <>
    <label className="workspace-selector">Sección
      <select value={section} onChange={event => setSection(Number(event.target.value))}>
        {items.map(([name], index) => <option key={name} value={index}>{name}</option>)}
      </select>
    </label>
    {items[section][1]}
  </>;
}
