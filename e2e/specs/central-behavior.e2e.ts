// Comportamento da Central no computador: nada pula (D6), nomes inteiros (D8), movimento reduzido (D9).
import { describe } from "mocha";
import { behaviorTests } from "../support/behavior-tests.ts";

describe("Central: comportamento no computador", function () {
	behaviorTests("pc");
});
