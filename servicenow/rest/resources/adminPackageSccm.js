// Nimbus REST resource: POST /v1/admin/package/sccm-done (Admin enrollment package SCCM done). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminPackageSccm', request, response);
})(request, response);
