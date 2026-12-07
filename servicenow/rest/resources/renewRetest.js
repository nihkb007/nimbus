// Nimbus REST resource: POST /v1/admin/package/renewal/retest (Admin enrollment package renewal retest). Signed-in Nimbus Admin, checked in IntuneImagingRenew.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('renewRetest', request, response);
})(request, response);
