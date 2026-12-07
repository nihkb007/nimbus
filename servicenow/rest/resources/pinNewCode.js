// Nimbus REST resource: POST /v1/tech/techcode/new (Tech new tech code). Signed-in technicians; makes their own new code.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('pinNewCode', request, response);
})(request, response);
