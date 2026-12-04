import { afterEach, describe, expect, it, vi } from 'vitest';
import { NavigationType } from 'react-router-dom';
import { pageOrigin, parentPage, returnToPage, trackPageReturns } from './page-back';

describe('direct-entry parent', () => {
  it.each([
    ['/dataset/bulk?kind=BLOCK', '/dataset/blocks'],
    ['/dataset/import?kind=REGION', '/dataset/bulk?kind=REGION'],
    ['/dataset/places?tab=regions&regionId=id', '/dataset/places?tab=regions'],
    ['/dataset/jobs?jobId=id', '/dataset/history'],
    ['/customers/id/plans', '/customers'],
    ['/locations/id/versions/version/edit', '/locations/id/versions/version'],
    ['/confirmed-trips/id/assign', '/confirmed-trips/id'],
    ['/itinerary-builder?userId=id', '/customers/id/plans'],
    ['/dataset/templates?editor=id', '/dataset/templates'],
    ['/dataset/places?tab=regions', null],
    ['/documents/estimate/render', null],
  ])('%s', (href, expected) => {
    const url = new URL(href!, 'http://localhost');
    expect(parentPage(url.pathname, url.search)).toBe(expected);
  });
});

describe('caller history', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('skips filter changes and uses the original entry after refresh', () => {
    const history = {
      state: {idx:0} as Record<string,unknown>,
      replaceState(value: Record<string,unknown>) {this.state = value;},
    };
    vi.stubGlobal('window', { history });
    const list = {key:'list', pathname:'/dataset/templates', search:'?page=2', hash:'#results'};
    const bulk = {key:'bulk', pathname:'/dataset/bulk', search:'?kind=JOURNEY', hash:''};
    const track = trackPageReturns(list);
    history.state = {idx:1};
    track(bulk, NavigationType.Push);
    history.state = {idx:2};
    const filtered = {...bulk,key:'filter',search:'?kind=PLACE'};
    track(filtered, NavigationType.Push);
    trackPageReturns(filtered);
    expect(pageOrigin()).toEqual({index:0,href:'/dataset/templates?page=2#results'});
    const navigate = vi.fn();
    returnToPage(navigate);
    expect(navigate).toHaveBeenCalledWith(-2);
  });
  it('uses an internal parent when the previous browser page is unknown', () => {
    vi.stubGlobal('window', {history:{length:10,state:{idx:0}},location:{pathname:'/dataset/jobs',search:''}});
    const navigate = vi.fn();
    returnToPage(navigate);
    expect(navigate).toHaveBeenCalledWith('/dataset/history',{replace:true});
  });
});
