// Nimbus REST resource: GET /v1/status (Imaging Status). Signed-in Nimbus Admin, checked in IntuneImagingStatus.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('statusGet', request, response);
})(request, response);
