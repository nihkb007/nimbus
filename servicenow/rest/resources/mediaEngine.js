// Nimbus REST resource: POST /v1/media/engine (Media publish engine). Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('mediaEngine', request, response);
})(request, response);
