// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console} from "forge-std/Script.sol";

/// The classic mistake: `private` only hides a variable from other contracts.
contract NaiveVault {
    string private password = "open sesame";
}

/// Local only (no --rpc-url): deploy NaiveVault in memory and read its storage like any node can.
contract Peek is Script {
    function run() external {
        NaiveVault naive = new NaiveVault();
        bytes32 slot0 = vm.load(address(naive), bytes32(0));
        console.log("$ cast storage <NaiveVault> 0");
        console.logBytes32(slot0);

        // Short strings sit in one slot: the text, then length * 2 in the last byte
        uint256 len = uint8(slot0[31]) / 2;
        bytes memory text = new bytes(len);
        for (uint256 i = 0; i < len; i++) text[i] = slot0[i];
        console.log("Decoded as text:", string(text));
    }
}
