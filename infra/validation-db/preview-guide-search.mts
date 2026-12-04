// Offline examples for the local screen preview. These queries normally read the guide service.
import {classifyVisitRegion} from '../../packages/domain/src/lib/visit-region';

const projects = [
  {id:'preview-steppe',name:'초원과 미니사막 (예시)',startedAt:'2026-11-01T01:00:00Z',scheduledEndedAt:'2026-11-05T10:00:00Z'},
  {id:'preview-gobi',name:'남고비 사막 여행 (예시)',startedAt:'2026-11-08T01:00:00Z',scheduledEndedAt:'2026-11-12T10:00:00Z'},
].map(project => ({...project, endedAt:project.scheduledEndedAt, isActive:false}));

const visits = [
  {id:'preview-steppe-stop',projectId:'preview-steppe',centerLatitude:47.92,centerLongitude:106.92,startedAt:'2026-11-02T03:00:00Z',endedAt:'2026-11-02T03:45:00Z'},
  {id:'preview-gobi-stop',projectId:'preview-gobi',centerLatitude:43.57,centerLongitude:104.42,startedAt:'2026-11-09T03:00:00Z',endedAt:'2026-11-09T03:45:00Z'},
].map(visit => ({...visit, projectName:projects.find(p=>p.id===visit.projectId)!.name,
  durationMs:Date.parse(visit.endedAt)-Date.parse(visit.startedAt),radiusMeters:30,pointCount:12,pinType:null,description:null,photoUrls:[]}));

export const previewGuideSearch = {
  leaderstepsActiveProjects: () => projects,
  guideProjectVisitRegions: () => visits.map(v=>({projectId:v.projectId,totalVisits:1,regions:[{region:classifyVisitRegion(v.centerLatitude,v.centerLongitude),visitCount:1}]})),
  guidePlaceVisits: ({projectId}:{projectId?:string}) => visits.filter(v=>v.projectId===projectId),
  guidePlaceVisitSamples: ({projectIds}:{projectIds:string[]}) => visits.filter(v=>projectIds.includes(v.projectId)),
  guideLiveLocations: () => [],
};
