type Props<Key extends string> = {
  label: string;
  field: Key;
  sort: Key;
  descending: boolean;
  onChange: (next: {sort: Key; descending: boolean}) => void;
};

export function DatasetSortHeader<Key extends string>({label, field, sort, descending, onChange}: Props<Key>) {
  const active = field === sort;
  return <th scope="col" aria-sort={active ? (descending ? 'descending' : 'ascending') : undefined}>
    <button type="button" className="dataset-sort-header"
      onClick={() => onChange({sort: field, descending: active ? !descending : field === 'updated'})}>
      {label}<span aria-hidden="true">{active ? (descending ? '↓' : '↑') : '↕'}</span>
    </button>
  </th>;
}
