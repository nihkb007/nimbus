// Nimbus REST resource: GET /v1/admin/sites (sites for naming). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminSites', request, response);
})(request, response);
