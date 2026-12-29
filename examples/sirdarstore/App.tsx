import { useState } from 'react';
import type { GraphLink, GraphNode } from 'sirdar-force-graph';
import { ForceGraph } from 'sirdar-force-graph/react';
import { relations, things } from './data.js';
import type { Thing } from './data.js';
import { crystal, storePicture } from './forms.js';

// The graph draws what it is given. What a colour, a size or a shape means is
// decided here, by the application.
const LOOKS: Record<Thing['group'], Partial<GraphNode>> = {
  Store: { size: 18, shape: storePicture },
  Licence: { color: '#c9702e' },
  'Query language': { color: '#4e8a57', size: 12, shape3D: crystal },
  Kind: { color: '#8a5fa0', size: 10, shape: 'square' },
};

const nodes: readonly GraphNode[] = things.map((thing) => ({
  ...LOOKS[thing.group],
  ...thing,
  caption: thing.group,
}));

const links: readonly GraphLink[] = relations.map((relation) =>
  relation.label === 'rdf:type'
    ? { ...relation, line: 'dashed', weak: true }
    : relation,
);

export function App() {
  const [licences, setLicences] = useState(true);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  return (
    <div className="page">
      <header>
        <label>
          <input
            type="checkbox"
            checked={licences}
            onChange={(event) => setLicences(event.target.checked)}
          />{' '}
          Licences
        </label>
        <output>
          {selected === null
            ? 'No node is selected'
            : `Selected: ${selected.label}`}
        </output>
      </header>
      <main>
        <ForceGraph
          nodes={nodes}
          links={links}
          settings={{
            labels: { links: true },
            texts: { graphName: 'Sirdarstore and what it is related to' },
          }}
          search={{ onChoose: 'highlight' }}
          load3D={() => import('sirdar-force-graph/3d')}
          isVisible={(node) => licences || node.group !== 'Licence'}
          onReveal={() => setLicences(true)}
          onSelect={setSelected}
        />
      </main>
    </div>
  );
}
