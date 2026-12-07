// Nimbus REST resource: POST /v1/tech/claims/{code}/claim (Tech claim device). Signed-in technician (x_intune_imaging).
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('techClaim', request, response);
})(request, response);
