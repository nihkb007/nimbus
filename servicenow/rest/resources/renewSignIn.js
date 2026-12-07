// Nimbus REST resource: POST /v1/admin/package/renewal/sign-in (Admin enrollment package renewal sign-in). Signed-in Nimbus Admin, checked in IntuneImagingRenew.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('renewSignIn', request, response);
})(request, response);
