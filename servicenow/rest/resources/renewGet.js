// Nimbus REST resource: GET /v1/admin/package/renewal (Admin enrollment package renewal). Signed-in Nimbus Admin, checked in IntuneImagingRenew.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('renewGet', request, response);
})(request, response);
