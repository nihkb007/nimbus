// Nimbus REST resource: POST /v1/admin/package/renewal/cancel (Admin enrollment package renewal cancel). Signed-in Nimbus Admin, checked in IntuneImagingRenew.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('renewCancel', request, response);
})(request, response);
