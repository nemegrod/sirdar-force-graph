/** What the graph is about, without a word on how it looks. */
export interface Thing {
  readonly id: string;
  readonly label: string;
  readonly group: 'Store' | 'Licence' | 'Query language' | 'Kind';
  readonly searchTerms?: readonly string[];
}

export interface Relation {
  readonly source: string;
  readonly target: string;
  readonly label: string;
}

export const things: readonly Thing[] = [
  {
    id: 'sirdarstore',
    label: 'Sirdarstore',
    group: 'Store',
    searchTerms: ['triple store', 'reasoner', 'OWL 2 RL'],
  },
  { id: 'oxigraph', label: 'Oxigraph', group: 'Store' },
  { id: 'mit', label: 'MIT', group: 'Licence' },
  { id: 'apache-2.0', label: 'Apache-2.0', group: 'Licence' },
  { id: 'sparql', label: 'SPARQL', group: 'Query language' },
  { id: 'graph-store', label: 'Graph store', group: 'Kind' },
];

export const relations: readonly Relation[] = [
  { source: 'sirdarstore', target: 'oxigraph', label: 'built on' },
  ...['sirdarstore', 'oxigraph'].flatMap((source) => [
    { source, target: 'mit', label: 'licence' },
    { source, target: 'apache-2.0', label: 'licence' },
    { source, target: 'sparql', label: 'query language' },
    { source, target: 'graph-store', label: 'rdf:type' },
  ]),
];
