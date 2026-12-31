/** The sample agreed for the React component. It only has to compile. */
import { useState } from 'react';
import type { GraphLink, GraphNode } from 'sirdar-force-graph';
import { ForceGraph } from 'sirdar-force-graph/react';
import 'sirdar-force-graph/style.css';

interface SampleProps {
  readonly nodes: readonly GraphNode[];
  readonly links: readonly GraphLink[];
}

export function AgreedSample({ nodes, links }: SampleProps) {
  const [licences, setLicences] = useState(false);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  return (
    <>
      <ForceGraph
        className="graph"
        nodes={nodes}
        links={links}
        settings={{
          layout: { kind: 'force' },
          sliders: { repulsion: { normal: 300 } },
          insets: { bottom: 88 },
          texts: { graphName: 'My graph', focus: 'Focus' },
        }}
        controls={['zoom', 'fit', 'pin', '3d', 'settings', 'layout']}
        menu={['focus', 'expand', 'collapse', 'hide', 'remove']}
        search={{ onChoose: 'highlight' }}
        load3D={() => import('sirdar-force-graph/3d')}
        isVisible={(node) => licences || node.group !== 'Licence'}
        onReveal={() => setLicences(true)}
        onSelect={(node) => setSelected(node)}
      />
      <p>{selected?.label}</p>
    </>
  );
}
