// Nimbus REST resource: POST /v1/tech/techcode/show (Tech show my tech code). Signed-in technicians; returns their own code only.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('pinShowCode', request, response);
})(request, response);
