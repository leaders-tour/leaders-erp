import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect} from 'vitest';
import {initialDisplay,regroupDisplay,type DisplayLeaf} from '@tour/validation';
import {CustomerDisplayPreview} from './CustomerDisplayPreview';
const leaves:DisplayLeaf[]=['낙타 체험','ATV 체험','모래썰매','점심식사'].map((phrase,i)=>({path:[`p${i}`],phrase,name:`내부 비공개 이름 ${i}`,entityId:`EL-SECRET-${i}`,version:99,participants:'INHERIT',sourceHidden:false,sourceTitle:''}));
describe('customer-facing preview',()=>{
 it('renders title and child phrases without source IDs, versions, costs or internal names',()=>{const d=regroupDisplay(initialDisplay(leaves,1),leaves,leaves.slice(0,3).map(l=>l.path),'g').display;d.groups[0]!.title='미니사막 체험';const html=renderToStaticMarkup(<CustomerDisplayPreview display={d} leaves={leaves}/>);for(const text of ['미니사막 체험','낙타 체험','ATV 체험','모래썰매','점심식사'])expect(html).toContain(text);for(const text of ['EL-SECRET','99','내부 비공개','원가'])expect(html).not.toContain(text);});
 it('escapes free text and scopes preview without modifying other groups',()=>{const d=initialDisplay(leaves,1);d.groups[0]!.items[0]!.text='<script>alert(1)</script>';const html=renderToStaticMarkup(<CustomerDisplayPreview display={d} leaves={leaves} selectedId="initial-0"/>);expect(html).toContain('&lt;script&gt;');expect(html).not.toContain('<script>');expect(html).not.toContain('점심식사');expect(d.groups).toHaveLength(4);const empty=renderToStaticMarkup(<CustomerDisplayPreview display={d} leaves={leaves} selectedId={null}/>);expect(empty).not.toContain('점심식사');});
});
