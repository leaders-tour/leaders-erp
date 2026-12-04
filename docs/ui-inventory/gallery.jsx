import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Button,Input,Textarea,StatusBadge} from '@tour/ui';
import {DatasetButton,DatasetTableAction,DatasetTabs,DatasetTable,DatasetSelectionBar,DatasetSelectAll,DatasetPagination} from '../../apps/web/src/features/dataset/ui';
import {DatasetSearchInput,DatasetSearchPicker,DatasetFilterChoices} from '../../apps/web/src/features/dataset/DatasetSearchSection';
import {DatasetListHeading} from '../../apps/web/src/features/dataset/DatasetListHeading';
import {DatasetSortHeader} from '../../apps/web/src/features/dataset/DatasetSortHeader';
import {ConfirmDialog} from '../../apps/web/src/components/ConfirmDialog';
import {TooltipHelpIcon} from '../../apps/web/src/components/TooltipHelpIcon';
import {DateRangePickerModal} from '../../apps/web/src/components/date-picker/DateRangePickerModal';
import {TimePickerModal} from '../../apps/web/src/components/date-picker/TimePickerModal';
import {DatePickerModal} from '../../apps/web/src/components/date-picker/DatePickerModal';

import {VisitActions, JourneyActions} from './PageActions';

const stories=[];
function add(group,id,title,source,Demo){stories.push({group,id,title,source,Demo})}
add('화면별 작업 메뉴','visits-actions','방문 장소 확인 · 화면 이동과 추가 도구','TelemetryOperatorPage',VisitActions);
add('화면별 작업 메뉴','journey-actions','여정 상세 · 편집과 더 보기','JourneyListDetail',JourneyActions);
for(const [id,title,C,variants] of [
  ['dataset','일정 데이터 버튼',DatasetButton,['primary','outline','soft','ghost']],
  ['base','기본 업무 버튼',Button,['default','primary','outline','destructive']]
]){
  for(const [i,variant] of variants.entries()){
    const label=(id==='base'?['등록','확인','취소','삭제']:['등록','편집','선택','닫기'])[i];
    add('버튼',id+'-'+variant,title+' · '+variant,id==="base"?"Button":"DatasetButton",()=> <div className="samples"><C variant={variant}>{label}</C><C variant={variant} disabled>{label}</C></div>);
  }
}
add('버튼','row-action','표 안의 작업','DatasetTableAction',()=> <DatasetTableAction>편집</DatasetTableAction>);
add('입력·선택','query','검색 입력','DatasetSearchInput',()=> <div className="dataset-search"><DatasetSearchInput aria-label="여정 검색" placeholder="여정 이름 또는 ID"/></div>);
add('입력·선택','input','한 줄 입력','Input',()=> <Input aria-label="장소 이름" placeholder="장소 이름"/>);
add('입력·선택','textarea','여러 줄 입력','Textarea',()=> <Textarea aria-label="변경 사유" placeholder="변경 사유"/>);
add('입력·선택','select','기본 드롭다운','dataset-search · select',()=> <div className="dataset-search"><label>국가<select defaultValue=""><option value="">전체 국가</option><option>몽골</option><option>대한민국</option></select></label></div>);
add('입력·선택','picker','검색형 드롭다운','DatasetSearchPicker',function Picker(){const [v,set]=useState('');return <div className="dataset-search"><DatasetSearchPicker label="국가" emptyLabel="전체 국가" options={[{id:'MN',label:'몽골'},{id:'KR',label:'대한민국'}]} value={v} onChange={set}/></div>});
for(const [id,title] of [['date','날짜 선택'],['range','기간 선택'],['time','시각 선택']]){
 add('입력·선택',id,title,{date:'DatePickerModal',range:'DateRangePickerModal',time:'TimePickerModal'}[id],function Calendar(){
  const [anchor,open]=useState(null),[v,set]=useState(''),[end,setEnd]=useState('');
  const props={open:!!anchor,value:v,anchorEl:anchor,onClose:()=>open(null),onChange:x=>{set(x);open(null)}};
  return <><DatasetButton onClick={e=>open(e.currentTarget)}>{v?(end?v+' ~ '+end:v):title}</DatasetButton>{id==='range'?<DateRangePickerModal open={!!anchor} from={v} to={end} onClose={props.onClose} onConfirm={(a,b)=>{set(a);setEnd(b);open(null)}}/>:id==='time'?<TimePickerModal {...props}/>:<DatePickerModal {...props}/>}</>
 });
}
add('탐색·필터','tabs','화면 전환 탭','DatasetTabs',function Tabs(){const [v,set]=useState('기본정보');return <DatasetTabs items={['기본정보','버전 비교','사용 현황'].map(id=>({id,label:id}))} activeId={v} onChange={set}/>});
add('탐색·필터','choices','조건 하나 선택','DatasetFilterChoices',function Choices(){const [v,set]=useState('전체');return <DatasetFilterChoices label="기간" options={['전체','1일','2일 이상'].map(x=>[x,x])} value={v} onChange={set}/>});
for(const mode of ['filter','view'])add('탐색·필터','heading-'+mode,mode==='view'?'목록 보기 전환':'목록 필터','DatasetListHeading · '+mode,function Heading(){const labels=mode==='view'?['코스 비교','사용 현황']:['전체','단일 요소','요소 세트'];const [v,set]=useState(labels[0]);return <DatasetListHeading title={mode==='view'?'여정 목록':'원본 목록'} count="3건" mode={mode} groupLabel="보기" value={v} choices={labels.map(value=>({value,label:value}))} onChange={set}/>});
add('표','table','행 선택·열 정렬','DatasetTable / DatasetSelectAll / DatasetSortHeader',function Rows(){const [sel,set]=useState([]),[sort,order]=useState({sort:'name',descending:false});const rows=['게르 캠프','낙타 체험'].sort((a,b)=>a.localeCompare(b,'ko'));if(sort.descending)rows.reverse();return <><DatasetSelectionBar count={sel.length} onClear={()=>set([])}/><DatasetTable><thead><tr><th><DatasetSelectAll label="전체 선택" total={2} selected={sel.length} onChange={on=>set(on?rows:[])}/></th><DatasetSortHeader label="활동 이름" field="name" {...sort} onChange={order}/></tr></thead><tbody>{rows.map(x=><tr key={x} data-selected={sel.includes(x)}><td><input type="checkbox" aria-label={x+' 선택'} checked={sel.includes(x)} onChange={e=>set(e.target.checked?[...sel,x]:sel.filter(y=>y!==x))}/></td><td>{x}</td></tr>)}</tbody></DatasetTable></>});
add('표','pagination','페이지 이동','DatasetPagination',function Pages(){const [page,set]=useState(1),[size,resize]=useState(10);return <DatasetPagination label="활동" page={page} total={36} pageSize={size} sizeOptions={[10,20]} onPageChange={set} onPageSizeChange={s=>{resize(s);set(1)}}/>});
add('상태·안내','badges','상태 배지','StatusBadge',()=> <div className="samples">{['auto','override','success','warning'].map((tone,i)=><StatusBadge key={tone} tone={tone} label={['자동','직접 입력','완료','확인 필요'][i]}/>)}</div>);
add('상태·안내','help','도움말','TooltipHelpIcon',()=> <TooltipHelpIcon content="여정에 저장된 값을 표시합니다."/>);
add('상태·안내','confirm','확인 대화상자','ConfirmDialog',function Confirm(){const [open,set]=useState(false);return <><DatasetButton onClick={()=>set(true)}>등록 내용 확인</DatasetButton><ConfirmDialog open={open} title="활동을 등록할까요?" description="예시 활동을 등록합니다." onCancel={()=>set(false)} onConfirm={()=>set(false)}/></>});

const groups=['전체',...new Set(stories.map(s=>s.group))], decisions=['제거','통일','개선'],key='erp-ui-review-v1';
function Gallery(){
 const [group,groupBy]=useState('전체'),[filter,filterBy]=useState('전체 판단'),[marks,mark]=useState(()=>{try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}}),[warning,warn]=useState('');
 function decide(id,value){const next={...marks};if(next[id]===value)delete next[id];else next[id]=value;mark(next);try{localStorage.setItem(key,JSON.stringify(next))}catch{warn('현재 브라우저에서는 판단을 이번 열람 동안만 보관합니다.')}}
 const shown=stories.filter(s=>(group==='전체'||s.group===group)&&(filter==='전체 판단'||filter===(marks[s.id]||'미분류')));
 return <main className="library"><header className="mast"><h1>ERP UI 인벤토리</h1><p>요소를 직접 써보고 검토할 후보를 표시하세요.</p></header><div className="frame"><aside><nav aria-label="요소 종류">{groups.map(g=><button key={g} aria-pressed={group===g} onClick={()=>groupBy(g)}>{g}<small>{stories.filter(s=>s.group===g||g==='전체').length}</small></button>)}</nav></aside><section><div className="bar"><h2>{group} <small>{shown.length}</small></h2><select aria-label="검토 결과" value={filter} onChange={e=>filterBy(e.target.value)}>{['전체 판단','미분류',...decisions].map(x=><option key={x}>{x}</option>)}</select></div>{warning&&<p role="status">{warning}</p>}<div className="tiles">{shown.map(({id,title,source,Demo})=><article className="tile" key={id}><header><h3>{title}</h3><code>{source}</code></header><div className="preview"><Demo/></div><footer>{decisions.map(d=><button key={d} aria-pressed={marks[id]===d} onClick={()=>decide(id,d)}>{d}</button>)}</footer></article>)}</div>{!shown.length&&<p>이 조건에 해당하는 요소가 없습니다.</p>}</section></div></main>
}
createRoot(document.getElementById('root')).render(<Gallery/>);
