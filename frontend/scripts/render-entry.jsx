import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import CustomerView from '../src/views/CustomerView';
import SetupPanel from '../src/views/SetupPanel';
import StaffNav from '../src/components/StaffNav';
import StaffAccess from '../src/components/StaffAccess';
import MenuDetailsFields from '../src/components/MenuDetailsFields';
import OwnerPages from '../src/views/OwnerPages';
import {ur,translateGuestError} from '../src/i18n/guestText';
export {ur,translateGuestError};
export {default as api,createOrder} from '../src/services/api';
export function guest(){return renderToStaticMarkup(<MemoryRouter initialEntries={['/table/1']}><Routes><Route path="/table/:tableNumber" element={<CustomerView/>}/></Routes></MemoryRouter>);}
export function setup(){return renderToStaticMarkup(<SetupPanel/>);}
export function navigation(){return renderToStaticMarkup(<MemoryRouter initialEntries={['/manage']}><StaffNav/></MemoryRouter>);}
export function details(){return renderToStaticMarkup(<MenuDetailsFields value={{}} onChange={()=>{}}/>);}
export function access(path){return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><StaffAccess><span>Workspace permitted</span></StaffAccess></MemoryRouter>);}
export function ownerPage(path){return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><Routes><Route path="/" element={<OwnerPages/>}/><Route path="/guide" element={<OwnerPages guide/>}/></Routes></MemoryRouter>);}
