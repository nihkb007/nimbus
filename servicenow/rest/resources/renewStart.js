// Nimbus REST resource: POST /v1/admin/package/renewal (Admin enrollment package renewal start). Signed-in Nimbus Admin, checked in IntuneImagingRenew.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('renewStart', request, response);
})(request, response);
