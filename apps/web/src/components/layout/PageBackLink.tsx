import { Link, useLocation, useNavigate } from 'react-router-dom';
import { pageOrigin, parentPage, returnToPage } from '../../app/page-back';

export function PageBackLink({ confirmLeave }: { confirmLeave?: () => boolean }) {
  const {pathname,search} = useLocation();
  const navigate = useNavigate();
  const parent = parentPage(pathname,search);
  if (!parent) return null;
  return <div className="page-back-row no-print" data-page-back={confirmLeave ? true : undefined}>
    <Link to={pageOrigin()?.href ?? parent} onClick={event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (window.dispatchEvent(new Event('erp:page-back', {cancelable:true})) && (!confirmLeave || confirmLeave())) returnToPage(navigate,parent);
    }}><span aria-hidden="true">←</span> 뒤로가기</Link>
  </div>;
}
