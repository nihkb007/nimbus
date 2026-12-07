// Nimbus REST resource: POST /v1/admin/sites (add or change a site). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminSiteSave', request, response);
})(request, response);
