const fields = [
  ['name_ur','Dish name in Urdu',120], ['description','Description',1500],
  ['description_ur','Description in Urdu',1500], ['portion','Portion / serving size',100],
  ['portion_ur','Portion in Urdu',100],
];
export default function MenuDetailsFields({value,onChange}) {
  const set=(key,next)=>onChange({...value,[key]:next});
  return <fieldset className="ds-form ds-dish-details"><legend className="ds-card-heading">Help guests choose</legend>
    {fields.map(([key,label,max])=><label className="ds-label" key={key}>{label}{key.includes('description')?<textarea rows={3} maxLength={max} dir={key.endsWith('_ur')?'rtl':'auto'} lang={key.endsWith('_ur')?'ur':undefined} className="ds-input" value={value[key]||''} onChange={e=>set(key,e.target.value)}/>:<input maxLength={max} dir={key.endsWith('_ur')?'rtl':'auto'} lang={key.endsWith('_ur')?'ur':undefined} className="ds-input" value={value[key]||''} onChange={e=>set(key,e.target.value)}/>}</label>)}
    <label className="ds-label">Dietary labels<select multiple className="ds-input" size={4} value={value.dietary_tags||[]} onChange={e=>set('dietary_tags',Array.from(e.target.selectedOptions,o=>o.value))}>{['Vegetarian','Vegan','Halal','Gluten-free','Dairy-free','Spicy'].map(tag=><option key={tag}>{tag}</option>)}</select><span className="ds-helper">Choose only labels your kitchen can verify. On a computer, hold Ctrl to select several.</span></label>
    <label className="ds-label">Contains allergens (comma separated)<input className="ds-input" maxLength={500} value={(value.allergens||[]).join(',')} onChange={e=>set('allergens',e.target.value.split(',').slice(0,20))} placeholder="Milk, eggs, peanuts"/><span className="ds-helper">List known ingredients. An empty list does not mean allergen-free.</span></label>
  </fieldset>;
}
