// Nimbus REST resource: GET /v1/admin/access (who holds which Imaging role). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminAccess', request, response);
})(request, response);
