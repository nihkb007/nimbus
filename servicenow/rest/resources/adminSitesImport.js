// Nimbus REST resource: POST /v1/admin/sites/import (sites from SCCM's OSDNameComputer.xml). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminSitesImport', request, response);
})(request, response);
