// Nimbus REST resource: GET /v1/tech/claims (Tech open claims). Signed-in technician (x_intune_imaging).
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('techClaims', request, response);
})(request, response);
